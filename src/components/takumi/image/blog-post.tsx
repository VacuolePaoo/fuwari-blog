import {
	fitTitleSize,
	measureTitleWidth,
	OG_FONT_STACK,
	OG_FONT_WEIGHT,
} from "../theme";

const TITLE_SIZES = [104, 96, 88, 84, 76, 68, 60, 52, 44, 38] as const;
const TITLE_MAX_WIDTH = 1050;

export default function BlogPostTemplate({
	title,
	background,
}: {
	title: string;
	background: string;
}) {
	const visualWidth = measureTitleWidth(title);
	const titleSize = fitTitleSize(visualWidth, TITLE_SIZES, TITLE_MAX_WIDTH);
	const letterSpacing = -Math.round(titleSize * 0.02 * 10) / 10;

	return (
		<div
			style={{
				position: "relative",
				display: "flex",
				width: "100%",
				height: "100%",
				backgroundColor: "#14110d",
				overflow: "hidden",
				fontFamily: OG_FONT_STACK.display,
			}}
		>
			<img
				src={background}
				style={{
					position: "absolute",
					top: 0,
					left: 0,
					width: "100%",
					height: "100%",
					objectFit: "cover",
				}}
			/>
			<div
				style={{
					position: "absolute",
					top: 0,
					left: 0,
					width: "100%",
					height: "100%",
					backgroundImage:
						"linear-gradient(to top, rgba(10, 8, 6, 0.92) 0%, rgba(10, 8, 6, 0.78) 18%, rgba(10, 8, 6, 0.46) 40%, rgba(10, 8, 6, 0.16) 64%, rgba(10, 8, 6, 0) 84%)",
				}}
			/>
			<div
				style={{
					position: "absolute",
					left: 68,
					right: 68,
					bottom: 58,
					display: "flex",
				}}
			>
				<div
					style={{
						display: "flex",
						fontFamily: OG_FONT_STACK.display,
						fontSize: titleSize,
						fontWeight: OG_FONT_WEIGHT.extrabold,
						lineHeight: 1.16,
						letterSpacing,
						color: "#ffffff",
						textShadow: "0 2px 24px rgba(0, 0, 0, 0.35)",
					}}
				>
					{title}
				</div>
			</div>
		</div>
	);
}