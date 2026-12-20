import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	buildSyncComment,
	formatBeijingTime,
	getBeijingDate,
} from "./comments.mjs";
import {
	APPLICANT_CATEGORIES,
	AVATARS_PUBLIC_DIR,
	AVATARS_YAML_DIR,
	COMMENT_MARKERS,
	FRIENDS_YAML_PATH,
	LABEL_APPLICATION,
	LABEL_REJECTED,
	STATUS_KEYS,
} from "./constants.mjs";
import { GitHubClient } from "./github-api.mjs";
import { parseIssueForm, validateApplication } from "./issue-form.mjs";
import { downloadAvatarWebp, formatError } from "./remote.mjs";
import { decideSyncAction, labelNames } from "./sync-state.mjs";
import { validateFriendsYaml } from "./validate.mjs";
import {
	addFriendEntry,
	findDuplicateDomain,
	findEntryByIssue,
	getCategories,
	hideFriendEntry,
	moveFriendEntry,
	StoreError,
	showFriendEntry,
	updateFriendEntry,
} from "./yaml-store.mjs";

const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);

export function runGit(args, { cwd, allowFail = false } = {}) {
	const result = spawnSync("git", args, {
		cwd,
		encoding: "utf8",
		env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
	});
	if (result.error) throw result.error;
	if (result.status !== 0 && !allowFail) {
		const output = `${result.stderr ?? ""}\n${result.stdout ?? ""}`
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 500);
		throw new Error(`git ${args.slice(0, 2).join(" ")} 失败：${output}`);
	}
	return result;
}

function resetToRemoteMain(rootDir) {
	runGit(["fetch", "origin", "main"], { cwd: rootDir });
	runGit(["reset", "--hard", "FETCH_HEAD"], { cwd: rootDir });
}

function cleanupUncommitted(rootDir, avatarFile) {
	try {
		resetToRemoteMain(rootDir);
	} catch {
		// 清理失败时不掩盖原始错误
	}
	if (!avatarFile) return;
	try {
		const tracked = runGit(
			["ls-files", "--error-unmatch", "--", avatarFile.path],
			{ cwd: rootDir, allowFail: true },
		);
		if (tracked.status !== 0) {
			fs.rmSync(path.join(rootDir, avatarFile.path), { force: true });
		}
	} catch {
		// 忽略清理异常
	}
}

export async function applyMutationAndPush({
	rootDir,
	mutate,
	avatarFile = null,
	runBuild = true,
	maxAttempts = 3,
}) {
	resetToRemoteMain(rootDir);
	const yamlAbs = path.join(rootDir, FRIENDS_YAML_PATH);

	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		if (attempt > 1) resetToRemoteMain(rootDir);
		const freshYaml = fs.readFileSync(yamlAbs, "utf8");
		const result = await mutate(freshYaml);
		if (!result.changed) return { changed: false, result };

		try {
			fs.writeFileSync(yamlAbs, result.yamlText);
			const pathsToAdd = [FRIENDS_YAML_PATH];
			if (avatarFile) {
				const avatarAbs = path.join(rootDir, avatarFile.path);
				fs.mkdirSync(path.dirname(avatarAbs), { recursive: true });
				fs.writeFileSync(avatarAbs, avatarFile.buffer);
				pathsToAdd.push(avatarFile.path);
			}

			const validationErrors = validateFriendsYaml(result.yamlText, {
				avatarExists: (relativePath) =>
					fs.existsSync(path.join(rootDir, relativePath)),
			});
			if (validationErrors.length > 0) {
				throw new StoreError(
					"validation-failed",
					`友链名单校验失败：${validationErrors.join("；")}`,
				);
			}

			if (runBuild) {
				const build = spawnSync("pnpm", ["build"], {
					cwd: rootDir,
					stdio: "inherit",
					env: process.env,
				});
				if (build.error) throw build.error;
				if (build.status !== 0) {
					throw new Error(
						`站点构建校验失败（退出码 ${build.status}），未推送到 main`,
					);
				}
			}

			runGit(["add", "--", ...pathsToAdd], { cwd: rootDir });
			const staged = runGit(["diff", "--cached", "--quiet"], {
				cwd: rootDir,
				allowFail: true,
			});
			if (staged.status === 0) return { changed: false, result };

			runGit(
				[
					"-c",
					"user.name=github-actions[bot]",
					"-c",
					"user.email=41898282+github-actions[bot]@users.noreply.github.com",
					"commit",
					"-m",
					result.message,
				],
				{ cwd: rootDir },
			);
			const sha = runGit(["rev-parse", "HEAD"], { cwd: rootDir }).stdout.trim();
			const push = runGit(["push", "origin", "HEAD:main"], {
				cwd: rootDir,
				allowFail: true,
			});
			if (push.status === 0) {
				return { changed: true, result, sha };
			}
			const pushError = `${push.stderr ?? ""} ${push.stdout ?? ""}`
				.replace(/\s+/g, " ")
				.trim()
				.slice(0, 300);
			throw new Error(`推送 main 失败：${pushError}`);
		} catch (error) {
			const isPushRejected = String(error.message).startsWith("推送 main 失败");
			cleanupUncommitted(rootDir, avatarFile);
			if (isPushRejected && attempt < maxAttempts) {
				console.log(
					`推送被拒绝，拉取最新 main 后重试（${attempt}/${maxAttempts}）`,
				);
				continue;
			}
			throw error;
		}
	}
	throw new Error("推送 main 失败，已达到最大重试次数");
}

function showCommitMessage(action, name, issueNumber) {
	if (action === "moved") {
		return `chore: 调整友链「${name}」分类（#${issueNumber}）`;
	}
	if (action === "restored") {
		return `feat: 恢复友链「${name}」显示（#${issueNumber}）`;
	}
	return `chore: 更新友链「${name}」（#${issueNumber}）`;
}

function commitUrlFor(repo, sha) {
	return `https://github.com/${repo}/commit/${sha}`;
}

export async function runSync({
	client,
	issueNumber,
	eventLabel,
	actor,
	rootDir = REPO_ROOT,
	runBuild = true,
	clock = new Date(),
	downloadAvatar = downloadAvatarWebp,
}) {
	const issue = await client.getIssue(issueNumber);
	const labels = labelNames(issue);
	if (!labels.includes(LABEL_APPLICATION)) {
		return { skipped: "not-friend-request" };
	}
	if (!actor || actor.endsWith("[bot]")) {
		return { skipped: "bot-or-missing-actor" };
	}
	const allowed = await client.getPermission(actor);
	if (!allowed) return { skipped: "no-permission" };

	const decision = decideSyncAction({ eventLabel, issueLabels: labels });
	if (decision.type === "ignore") return { skipped: decision.reason };

	const processedAt = formatBeijingTime(clock);
	const issueUrl = `https://github.com/${client.repo}/issues/${issueNumber}`;
	const yamlAbs = path.join(rootDir, FRIENDS_YAML_PATH);
	const readYaml = () => fs.readFileSync(yamlAbs, "utf8");
	const post = async (payload) => {
		try {
			await client.upsertComment(
				issueNumber,
				COMMENT_MARKERS.SYNC,
				buildSyncComment({ ...payload, processedAt }),
			);
		} catch (error) {
			console.error(`更新 Issue 评论失败：${formatError(error)}`);
		}
	};
	const removeLabels = async (names) => {
		for (const name of names ?? []) {
			await client.removeLabel(issueNumber, name);
		}
	};
	const closeIssueIfOpen = async () => {
		if (issue.state === "closed") return;
		try {
			await client.closeIssue(issueNumber);
		} catch (error) {
			console.error(`关闭 Issue 失败：${formatError(error)}`);
		}
	};

	const syncNewApproved = async (labelCategory) => {
		await removeLabels(decision.removeStatusLabels);
		if (decision.categoryCount > 1) {
			await post({
				outcome: "error",
				headline: "存在多个分类标签，未写入友链名单。",
				details: ["保留一个分类标签后重新添加「友链：已通过」。"],
			});
			return { action: "error" };
		}

		const parsedForm = parseIssueForm(issue.body ?? "");
		let targetCategory = labelCategory;
		if (!targetCategory) {
			const formCategory = parsedForm.category?.trim() ?? "";
			if (APPLICANT_CATEGORIES.includes(formCategory)) {
				targetCategory = formCategory;
			} else {
				await post({
					outcome: "error",
					headline: "尚未选择分类。",
					details: [
						"在申请单中选择生活或技术，或由站长添加「友链分类：精选」或「友链分类：好友」标签。",
					],
				});
				return { action: "waiting-category" };
			}
		}

		let yamlText;
		let existing;
		let categories;
		try {
			yamlText = readYaml();
			existing = findEntryByIssue(yamlText, issueUrl);
			categories = getCategories(yamlText);
		} catch (error) {
			await post({
				outcome: "error",
				headline: "读取友链名单失败，未写入任何内容。",
				details: [formatError(error)],
			});
			return { action: "error" };
		}

		if (!categories.some((item) => item.category === targetCategory)) {
			await post({
				outcome: "error",
				headline: `分类「${targetCategory}」不存在。`,
				details: [
					"先在 src/data/friends.yaml 创建分类和图标，并创建同名分类标签后重试。",
				],
			});
			return { action: "error" };
		}

		if (existing && !existing.visible) {
			const preview = showFriendEntry(yamlText, {
				issueUrl,
				categoryName: targetCategory,
			});
			if (!preview.changed) {
				await post({
					outcome: "info",
					headline: `友链「${preview.entry.name}」已经是显示状态，无需变更。`,
				});
				await closeIssueIfOpen();
				return { action: "unchanged" };
			}
			let pushResult;
			try {
				pushResult = await applyMutationAndPush({
					rootDir,
					runBuild,
					mutate: (freshYaml) => {
						const result = showFriendEntry(freshYaml, {
							issueUrl,
							categoryName: targetCategory,
						});
						return {
							...result,
							message: showCommitMessage(
								result.action,
								result.entry.name,
								issueNumber,
							),
						};
					},
				});
			} catch (error) {
				await post({
					outcome: "error",
					headline: "恢复显示失败，main 未更新。",
					details: [formatError(error)],
				});
				return { action: "error" };
			}
			if (!pushResult.changed) {
				await post({
					outcome: "info",
					headline: "友链名单没有变化，无需提交。",
				});
				return { action: "unchanged" };
			}
			const result = pushResult.result;
			const name = result.entry.name;
			await post({
				outcome: "success",
				headline: `已恢复「${name}」的显示。`,
				details: [`当前分类：「${targetCategory}」`],
				commitUrl: commitUrlFor(client.repo, pushResult.sha),
			});
			await closeIssueIfOpen();
			return { action: result.action, sha: pushResult.sha };
		}

		if (!existing) {
			const parsed = parsedForm;
			const validation = validateApplication(parsed);
			if (!validation.valid) {
				await post({
					outcome: "error",
					headline: "申请内容校验未通过，未写入友链名单。",
					details: validation.errors,
				});
				return { action: "error" };
			}
			const friend = validation.normalized;
			const duplicate = findDuplicateDomain(yamlText, friend.url);
			if (duplicate) {
				await post({
					outcome: "error",
					headline: `域名已被友链「${duplicate.name}」收录，未重复写入。`,
					details: [
						`原记录：${duplicate.categoryName} / ${duplicate.issue || "无 Issue 记录"}${duplicate.visible ? "" : "（当前隐藏）"}`,
					],
				});
				return { action: "duplicate" };
			}

			let avatar;
			try {
				avatar = await downloadAvatar(friend.avatarUrl);
			} catch (error) {
				await post({
					outcome: "error",
					headline: "头像处理失败，未写入友链名单。",
					details: [
						formatError(error),
						"修正头像地址后重新添加「友链：已通过」重试。",
					],
				});
				return { action: "error" };
			}

			const avatarFileName = `friend-${issueNumber}.webp`;
			const avatarYamlPath = `${AVATARS_YAML_DIR}/${avatarFileName}`;
			const avatarRepoPath = `${AVATARS_PUBLIC_DIR}/${avatarFileName}`;
			const date = getBeijingDate(clock);
			let pushResult;
			try {
				pushResult = await applyMutationAndPush({
					rootDir,
					runBuild,
					avatarFile: { path: avatarRepoPath, buffer: avatar.buffer },
					mutate: (freshYaml) => {
						const result = addFriendEntry(freshYaml, {
							categoryName: targetCategory,
							friend,
							avatarPath: avatarYamlPath,
							date,
							issueUrl,
						});
						return {
							...result,
							message: `feat: 收录友链「${friend.name}」（#${issueNumber}）`,
						};
					},
				});
			} catch (error) {
				const detail =
					error instanceof StoreError ? error.message : formatError(error);
				await post({
					outcome: "error",
					headline: "写入或推送失败，main 未更新。",
					details: [detail],
				});
				return { action: "error" };
			}
			if (!pushResult.changed) {
				await post({
					outcome: "info",
					headline: "友链名单没有变化，无需提交。",
				});
				return { action: "unchanged" };
			}
			await post({
				outcome: "success",
				headline: `已收录「${friend.name}」到分类「${targetCategory}」。`,
				details: [
					`加入日期：${date}`,
					`头像已转换为 256×256 WebP：${avatarRepoPath}`,
				],
				commitUrl: commitUrlFor(client.repo, pushResult.sha),
			});
			await closeIssueIfOpen();
			return { action: "added", sha: pushResult.sha };
		}

		// 已收录且正在显示：站长重新加「已通过」或改分类标签视为更新资料
		const parsedUpdate = parsedForm;
		const updateValidation = validateApplication(parsedUpdate);
		if (!updateValidation.valid) {
			await post({
				outcome: "error",
				headline: "申请内容校验未通过，未更新友链名单。",
				details: updateValidation.errors,
			});
			return { action: "error" };
		}
		const updatedFriend = updateValidation.normalized;
		const updateDuplicate = findDuplicateDomain(yamlText, updatedFriend.url, {
			excludeIssueUrl: issueUrl,
		});
		if (updateDuplicate) {
			await post({
				outcome: "error",
				headline: `域名已被友链「${updateDuplicate.name}」收录，未更新。`,
				details: [
					`原记录：${updateDuplicate.categoryName} / ${updateDuplicate.issue || "无 Issue 记录"}${updateDuplicate.visible ? "" : "（当前隐藏）"}`,
				],
			});
			return { action: "duplicate" };
		}
		let updateAvatar;
		try {
			updateAvatar = await downloadAvatar(updatedFriend.avatarUrl);
		} catch (error) {
			await post({
				outcome: "error",
				headline: "头像处理失败，未更新友链名单。",
				details: [
					formatError(error),
					"修正头像地址后重新添加「友链：已通过」重试。",
				],
			});
			return { action: "error" };
		}
		const updateAvatarFileName = `friend-${issueNumber}.webp`;
		const updateAvatarYamlPath = `${AVATARS_YAML_DIR}/${updateAvatarFileName}`;
		const updateAvatarRepoPath = `${AVATARS_PUBLIC_DIR}/${updateAvatarFileName}`;
		let updatePush;
		try {
			updatePush = await applyMutationAndPush({
				rootDir,
				runBuild,
				avatarFile: { path: updateAvatarRepoPath, buffer: updateAvatar.buffer },
				mutate: (freshYaml) => {
					const info = findEntryByIssue(freshYaml, issueUrl);
					if (!info) {
						throw new StoreError(
							"not-found",
							"友链已不在最新名单中，请重新添加「友链：已通过」",
						);
					}
					if (!info.visible) {
						const result = showFriendEntry(freshYaml, {
							issueUrl,
							categoryName: targetCategory,
						});
						return {
							...result,
							changed: true,
							message: showCommitMessage(
								result.action,
								result.entry.name,
								issueNumber,
							),
						};
					}
					const result = updateFriendEntry(freshYaml, {
						issueUrl,
						categoryName: targetCategory,
						friend: updatedFriend,
						avatarPath: updateAvatarYamlPath,
					});
					return {
						...result,
						changed: true,
						message: `feat: 更新友链「${result.entry.name}」（#${issueNumber}）`,
					};
				},
			});
		} catch (error) {
			const detail =
				error instanceof StoreError ? error.message : formatError(error);
			await post({
				outcome: "error",
				headline: "更新或推送失败，main 未更新。",
				details: [detail],
			});
			return { action: "error" };
		}
		if (!updatePush.changed) {
			await post({
				outcome: "info",
				headline: `友链「${updatedFriend.name}」资料没有变化。`,
			});
			await closeIssueIfOpen();
			return { action: "unchanged" };
		}
		await post({
			outcome: "success",
			headline: `已更新「${updatedFriend.name}」的资料。`,
			details: [`当前分类：「${targetCategory}」`],
			commitUrl: commitUrlFor(client.repo, updatePush.sha),
		});
		await closeIssueIfOpen();
		return {
			action: updatePush.result.action,
			sha: updatePush.sha,
		};
	};

	const syncHidden = async () => {
		let existing;
		try {
			existing = findEntryByIssue(readYaml(), issueUrl);
		} catch (error) {
			await post({
				outcome: "error",
				headline: "读取友链名单失败，未做任何修改。",
				details: [formatError(error)],
			});
			return { action: "error" };
		}
		if (!existing) {
			await client.removeLabel(issueNumber, decision.targetStatusLabel);
			await post({
				outcome: "error",
				headline: "尚未收录该友链。",
				details: ["待审核申请可等待审核，或添加「友链：未通过」。"],
			});
			return { action: "error" };
		}
		await removeLabels(decision.removeStatusLabels);
		let pushResult;
		try {
			pushResult = await applyMutationAndPush({
				rootDir,
				runBuild,
				mutate: (freshYaml) => {
					const result = hideFriendEntry(freshYaml, { issueUrl });
					return {
						...result,
						message: `chore: 隐藏友链「${result.entry.name}」（#${issueNumber}）`,
					};
				},
			});
		} catch (error) {
			await post({
				outcome: "error",
				headline: "隐藏友链失败，main 未更新。",
				details: [formatError(error)],
			});
			return { action: "error" };
		}
		const name = pushResult.result.entry.name;
		if (!pushResult.changed) {
			await post({
				outcome: "info",
				headline: `友链「${name}」已经是隐藏状态，无需变更。`,
			});
			return { action: "unchanged" };
		}
		await post({
			outcome: "success",
			headline: `已隐藏「${name}」。`,
			details: ["写入 visible: false，页面、OPML 与随机串门不再显示。"],
			commitUrl: commitUrlFor(client.repo, pushResult.sha),
		});
		return { action: "hidden", sha: pushResult.sha };
	};

	const syncHiddenCategoryMove = async (targetCategory) => {
		let existing;
		try {
			existing = findEntryByIssue(readYaml(), issueUrl);
		} catch (error) {
			await post({
				outcome: "error",
				headline: "读取友链名单失败，未做任何修改。",
				details: [formatError(error)],
			});
			return { action: "error" };
		}
		if (!existing) {
			await post({
				outcome: "error",
				headline: "没有找到可调整分类的友链记录。",
				details: ["请先通过审核收录后再调整分类。"],
			});
			return { action: "error" };
		}
		let pushResult;
		try {
			pushResult = await applyMutationAndPush({
				rootDir,
				runBuild,
				mutate: (freshYaml) => {
					const result = moveFriendEntry(freshYaml, {
						issueUrl,
						categoryName: targetCategory,
					});
					return {
						...result,
						message: `chore: 调整友链「${result.entry.name}」分类（#${issueNumber}）`,
					};
				},
			});
		} catch (error) {
			await post({
				outcome: "error",
				headline: "调整分类失败，main 未更新。",
				details: [formatError(error)],
			});
			return { action: "error" };
		}
		const name = pushResult.result.entry.name;
		if (!pushResult.changed) {
			await post({
				outcome: "info",
				headline: `友链「${name}」已经在分类「${targetCategory}」中，无需变更。`,
			});
			return { action: "unchanged" };
		}
		await post({
			outcome: "success",
			headline: `已将「${name}」移到分类「${targetCategory}」，保持隐藏状态。`,
			commitUrl: commitUrlFor(client.repo, pushResult.sha),
		});
		return { action: "moved", sha: pushResult.sha };
	};

	const syncRejected = async () => {
		let existing;
		try {
			existing = findEntryByIssue(readYaml(), issueUrl);
		} catch (error) {
			await post({
				outcome: "error",
				headline: "读取友链名单失败，未做任何修改。",
				details: [formatError(error)],
			});
			return { action: "error" };
		}
		if (existing) {
			await client.removeLabel(issueNumber, LABEL_REJECTED);
			await post({
				outcome: "error",
				headline: "该友链已收录，「未通过」不会删除现有条目。",
				details: ["如需下架请添加「友链：已隐藏」。"],
			});
			return { action: "error" };
		}
		await removeLabels(decision.removeStatusLabels);
		await post({
			outcome: "success",
			headline: "该友链申请未通过，不写入友链名单。",
		});
		await closeIssueIfOpen();
		return { action: "rejected" };
	};

	try {
		if (decision.type === "ambiguous-status") {
			await post({
				outcome: "error",
				headline: "存在多个状态标签，未处理。",
				details: ["只保留一个状态标签后重试。"],
			});
			return { action: "error" };
		}

		if (decision.type === "pending") {
			await removeLabels(decision.removeStatusLabels);
			return { action: "noop" };
		}

		if (decision.type === "category-pending") {
			await removeLabels(decision.removeCategoryLabels);
			await removeLabels(decision.removeStatusLabels);
			return { action: "noop" };
		}

		if (decision.type === "status") {
			if (decision.targetStatusKey === STATUS_KEYS.APPROVED) {
				return syncNewApproved(decision.targetCategory);
			}
			if (decision.targetStatusKey === STATUS_KEYS.HIDDEN) {
				return syncHidden();
			}
			if (decision.targetStatusKey === STATUS_KEYS.REJECTED) {
				return syncRejected();
			}
			return { action: "noop" };
		}

		if (decision.type === "category") {
			await removeLabels(decision.removeCategoryLabels);
			if (decision.targetStatusKey === STATUS_KEYS.APPROVED) {
				return syncNewApproved(decision.targetCategory);
			}
			if (decision.targetStatusKey === STATUS_KEYS.HIDDEN) {
				return syncHiddenCategoryMove(decision.targetCategory);
			}
			if (decision.targetStatusKey === STATUS_KEYS.REJECTED) {
				return { action: "noop" };
			}
		}
		return { action: "noop" };
	} catch (error) {
		try {
			await post({
				outcome: "error",
				headline: "处理友链申请时出错，main 未更新。",
				details: [formatError(error)],
			});
		} catch {
			// 评论失败时保留原始错误
		}
		throw error;
	}
}

async function main() {
	const token = process.env.GITHUB_TOKEN;
	const repo = process.env.GITHUB_REPOSITORY;
	const issueNumber = Number(process.env.ISSUE_NUMBER);
	const eventLabel = process.env.EVENT_LABEL ?? "";
	const actor = process.env.TRIGGER_ACTOR ?? "";
	if (!token || !repo || !Number.isInteger(issueNumber) || issueNumber <= 0) {
		throw new Error("缺少 GITHUB_TOKEN、GITHUB_REPOSITORY 或 ISSUE_NUMBER");
	}
	const client = new GitHubClient({ token, repo });
	const result = await runSync({
		client,
		issueNumber,
		eventLabel,
		actor,
	});
	console.log(JSON.stringify(result));
}

const isEntrypoint =
	process.argv[1] &&
	pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
	main().catch((error) => {
		console.error(error);
		process.exitCode = 1;
	});
}
