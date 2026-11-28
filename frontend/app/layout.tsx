import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "./components/shell/AppShell";

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: "GML — Grand Master Ledger",
	description:
		"Import your chess.com or Lichess games, read the engine's verdict on every move, and keep a ledger of what to fix next.",
};

/**
 * Dark is the product's default world, so `dark` ships on <html> and the
 * inline script only has to swap to `light` when the player chose it. This
 * keeps the first paint flash-free in both directions.
 */
const themeInitScript = `(function(){try{if(localStorage.getItem("gml-theme")==="light"){document.documentElement.classList.remove("dark");document.documentElement.classList.add("light")}}catch(e){}})();`;

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" className="dark" suppressHydrationWarning>
			<body
				className={`${geistSans.variable} ${geistMono.variable} antialiased`}
			>
				<script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
				<AppShell>{children}</AppShell>
			</body>
		</html>
	);
}
