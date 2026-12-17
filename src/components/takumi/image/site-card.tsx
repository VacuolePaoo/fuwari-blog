import { OG_FONT_STACK, OG_FONT_WEIGHT } from "../theme";

export default function SiteCard({
	brand,
	tagline,
	background,
}: {
	brand: string;
	tagline: string;
	background: string;
}) {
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
					backgroundColor: "rgba(12, 10, 8, 0.38)",
				}}
			/>
			<div
				style={{
					position: "absolute",
					top: 0,
					left: 0,
					width: "100%",
					height: "100%",
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
					gap: 20,
					padding: "0 60px",
				}}
			>
				<div
					style={{
						display: "flex",
						fontFamily: OG_FONT_STACK.display,
						fontSize: 118,
						fontWeight: OG_FONT_WEIGHT.extrabold,
						lineHeight: 1.05,
						letterSpacing: -2.4,
						color: "#ffffff",
						textShadow: "0 4px 30px rgba(0, 0, 0, 0.35)",
					}}
				>
					{brand}
				</div>
				{tagline && (
					<div
						style={{
							display: "flex",
							fontFamily: OG_FONT_STACK.display,
							fontSize: 40,
							fontWeight: OG_FONT_WEIGHT.semibold,
							lineHeight: 1.3,
							letterSpacing: 2,
							color: "rgba(255, 255, 255, 0.9)",
							textShadow: "0 2px 18px rgba(0, 0, 0, 0.35)",
						}}
					>
						{tagline}
					</div>
				)}
			</div>
		</div>
	);
}