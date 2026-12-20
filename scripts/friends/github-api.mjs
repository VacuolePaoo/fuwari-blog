import { LABEL_APPLICATION } from "./constants.mjs";

export class GitHubApiError extends Error {
	constructor(message, status) {
		super(message);
		this.name = "GitHubApiError";
		this.status = status;
	}
}

export class GitHubClient {
	constructor({ token, repo }) {
		this.token = token;
		this.repo = repo;
		this.base = `https://api.github.com/repos/${repo}`;
	}

	async request(method, path, { body, allowStatuses = [] } = {}) {
		const url = path.startsWith("http") ? path : `${this.base}${path}`;
		const headers = {
			accept: "application/vnd.github+json",
			"x-github-api-version": "2022-11-28",
			"user-agent": "VacuoleBlog-Friends-Automation/1.0",
		};
		if (this.token) headers.authorization = `Bearer ${this.token}`;
		if (body !== undefined) headers["content-type"] = "application/json";

		const response = await fetch(url, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
		});

		if (allowStatuses.includes(response.status)) {
			await response.body?.cancel();
			return { status: response.status, data: null };
		}
		if (!response.ok) {
			const text = await response.text();
			throw new GitHubApiError(
				`GitHub API ${method} ${path} 失败（${response.status}）：${text.slice(0, 300)}`,
				response.status,
			);
		}
		if (response.status === 204) return { status: 204, data: null };
		return { status: response.status, data: await response.json() };
	}

	async getIssue(number) {
		const { data } = await this.request("GET", `/issues/${number}`);
		return data;
	}

	async getRepo() {
		const { data } = await this.request("GET", "", {
			allowStatuses: [403, 404],
		});
		return data;
	}

	async getIssueComments(number) {
		const comments = [];
		for (let page = 1; page <= 10; page++) {
			const { data } = await this.request(
				"GET",
				`/issues/${number}/comments?per_page=100&page=${page}`,
			);
			comments.push(...data);
			if (data.length < 100) break;
		}
		return comments;
	}

	async upsertComment(number, marker, body) {
		const comments = await this.getIssueComments(number);
		const existing = comments.find(
			(comment) =>
				typeof comment.body === "string" &&
				comment.body.trimStart().startsWith(marker) &&
				comment.user?.login?.endsWith("[bot]"),
		);
		if (existing) {
			const { data } = await this.request(
				"PATCH",
				`/issues/comments/${existing.id}`,
				{ body: { body } },
			);
			return data;
		}
		const { data } = await this.request("POST", `/issues/${number}/comments`, {
			body: { body },
		});
		return data;
	}

	async addLabels(number, labels) {
		if (!labels.length) return [];
		const { data } = await this.request("POST", `/issues/${number}/labels`, {
			body: { labels },
		});
		return data;
	}

	async removeLabel(number, label) {
		await this.request(
			"DELETE",
			`/issues/${number}/labels/${encodeURIComponent(label)}`,
			{ allowStatuses: [404] },
		);
	}

	async closeIssue(number) {
		const { data } = await this.request("PATCH", `/issues/${number}`, {
			body: { state: "closed", state_reason: "completed" },
		});
		return data;
	}

	async getPermission(username) {
		if (!username || username.endsWith("[bot]")) return false;
		const { data } = await this.request(
			"GET",
			`/collaborators/${encodeURIComponent(username)}/permission`,
			{ allowStatuses: [403, 404] },
		);
		if (data) {
			if (["admin", "write"].includes(data.permission)) return true;
			if (["admin", "maintain", "write"].includes(data.role_name)) return true;
			return false;
		}
		const repo = await this.getRepo();
		return (
			Boolean(repo?.owner?.login) &&
			repo.owner.login.toLowerCase() === username.toLowerCase()
		);
	}

	async listOpenFriendIssues() {
		const { data } = await this.request(
			"GET",
			`/issues?state=open&labels=${encodeURIComponent(LABEL_APPLICATION)}&per_page=100`,
		);
		return data.filter((item) => !item.pull_request);
	}
}
