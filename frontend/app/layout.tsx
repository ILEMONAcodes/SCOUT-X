import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
	title: "SCOUT-X | GTM Intelligence",
	description: "AI-assisted account discovery, company research, decision-maker finding, and personalized outreach.",
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en">
			<body><AuthProvider>{children}</AuthProvider></body>
		</html>
	);
}
