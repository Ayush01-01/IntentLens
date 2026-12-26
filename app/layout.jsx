import "@fontsource-variable/dm-sans";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./globals.css";

export const metadata = {
  title: "IntentLens · Role-based search",
  description: "Compare sources for sales, security and engineering from a single search.",
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
