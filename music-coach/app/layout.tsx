export const metadata = {
  title: "Live Music Coach",
  description: "Mic analyzer for notes, chords, keys, and suggestions",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
