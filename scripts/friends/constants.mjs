export const FRIENDS_YAML_PATH = "src/data/friends.yaml";
export const AVATARS_PUBLIC_DIR = "public/friends/avatars";
export const AVATARS_YAML_DIR = "avatars";
export const AVATAR_SIZE = 256;

export const SITE_HOST = "vacu.top";
export const SITE_URL = "https://www.vacu.top/";

export const LABEL_APPLICATION = "友链申请";
export const LABEL_PENDING = "友链：待审核";
export const LABEL_APPROVED = "友链：已通过";
export const LABEL_HIDDEN = "友链：已隐藏";
export const LABEL_REJECTED = "友链：未通过";
export const CATEGORY_LABEL_PREFIX = "友链分类：";
export const APPLICANT_CATEGORIES = Object.freeze(["生活", "技术"]);

export const STATUS_KEYS = Object.freeze({
	PENDING: "pending",
	APPROVED: "approved",
	HIDDEN: "hidden",
	REJECTED: "rejected",
});

export const STATUS_TO_LABEL = Object.freeze({
	[STATUS_KEYS.PENDING]: LABEL_PENDING,
	[STATUS_KEYS.APPROVED]: LABEL_APPROVED,
	[STATUS_KEYS.HIDDEN]: LABEL_HIDDEN,
	[STATUS_KEYS.REJECTED]: LABEL_REJECTED,
});

export const LABEL_TO_STATUS = Object.freeze({
	[LABEL_PENDING]: STATUS_KEYS.PENDING,
	[LABEL_APPROVED]: STATUS_KEYS.APPROVED,
	[LABEL_HIDDEN]: STATUS_KEYS.HIDDEN,
	[LABEL_REJECTED]: STATUS_KEYS.REJECTED,
});

export const STATUS_LABELS = Object.freeze(Object.keys(LABEL_TO_STATUS));

export const COMMENT_MARKERS = Object.freeze({
	PRECHECK: "<!-- friends-precheck-comment -->",
	SYNC: "<!-- friends-sync-comment -->",
});

export const CHECKBOX_ITEMS = Object.freeze([
	"站点可正常访问，内容合规",
	"同意在友链页面展示以上信息",
	"站点已添加本站（www.vacu.top）的友链",
]);

export const LIMITS = Object.freeze({
	NAME_MAX: 24,
	DESCRIPTION_MAX: 60,
	URL_MAX: 512,
	AVATAR_MAX_BYTES: 5 * 1024 * 1024,
	AVATAR_MIN_SIDE: 16,
	AVATAR_MAX_SIDE: 8192,
	PAGE_MAX_BYTES: 1024 * 1024,
	FEED_MAX_BYTES: 512 * 1024,
	FETCH_TIMEOUT_MS: 8000,
	MAX_REDIRECTS: 3,
});

export function isStatusLabel(label) {
	return Object.hasOwn(LABEL_TO_STATUS, label);
}

export function isCategoryLabel(label) {
	return label.startsWith(CATEGORY_LABEL_PREFIX);
}
