import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-screen place-items-center px-4 text-center">
      <div>
        <Logo className="mb-8" />
        <p className="font-display text-7xl font-semibold text-teal-200">404</p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-teal-900">We couldn’t find that page</h1>
        <p className="mt-2 text-sm text-ink-soft">It may have moved, or the link may be wrong.</p>
        <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-teal-600 px-5 text-sm font-medium text-white hover:bg-teal-700">Go to the homepage</Link>
      </div>
    </main>
  );
}
