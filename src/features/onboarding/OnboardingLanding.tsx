import { ArrowRight, Bike, CheckCircle2, Cookie, Pill, Scissors, ShoppingBasket, Smartphone, Store, Timer, Users, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui';

const WHO = [
  { icon: ShoppingBasket, label: 'Kirana & grocery' },
  { icon: Scissors, label: 'Salon & beauty' },
  { icon: Pill, label: 'Pharmacy' },
  { icon: Cookie, label: 'Bakery & food' },
  { icon: Smartphone, label: 'Electronics & repair' },
  { icon: Wrench, label: 'Home services' },
];

const WHY = [
  { icon: Store, title: 'Free digital store', text: 'Your own online storefront with your logo, photos and opening hours, at zero setup cost.' },
  { icon: Users, title: 'Customers nearby', text: 'People around you find your shop on the map and order or book in a few taps.' },
  { icon: Bike, title: 'Delivery support', text: 'We help with logistics so you can focus on your products and customers.' },
  { icon: Smartphone, title: 'Run it from your phone', text: 'Accept orders, manage stock, staff and bookings from your vendor portal.' },
];

const HOW = [
  { title: 'Register', text: 'Your details, shop location, hours and what you sell. Documents can be added later.' },
  { title: 'We verify', text: 'Our team reviews your application within 24–48 hours and contacts you if anything is missing.' },
  { title: 'Go live', text: 'Your shop appears to customers nearby and you start getting orders and bookings.' },
];

const FAQ = [
  {
    q: 'What do I need to register?',
    a: 'Your name, mobile number (we verify it with an OTP), shop name and address. GST and documents such as your licence or ID are optional while registering; our team may ask for them during review.',
  },
  { q: 'Is there a fee to register?', a: 'No. Registering and setting up your digital store is free.' },
  { q: 'I offer services, not products. Can I join?', a: 'Yes. Salons, repair shops and other service providers can list their services, staff and opening hours and take bookings.' },
  { q: 'How long does approval take?', a: "Usually 24–48 hours. You'll get updates by SMS and email." },
];

/** The seller-registration landing page (formerly api.thenearbyshop.com/vendors/onboarding/). */
export function OnboardingLanding({ onStart }: { onStart: () => void }) {
  const start = (
    <Button size="lg" onClick={onStart}>
      Register your shop <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
    </Button>
  );
  return (
    <div className="space-y-10 pb-10">
      <section className="grid items-center gap-8 pt-4 lg:grid-cols-2">
        <div className="space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 dark:bg-brand-900/20">India's hyperlocal marketplace</span>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
            Bring your shop online.
            <span className="block text-brand-700">Get customers from your neighbourhood.</span>
          </h1>
          <p className="text-ink-muted">
            Grocery store, salon, pharmacy, bakery or repair shop: list your products and services on TheNearByShop and get orders and bookings from people living near you.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {start}
            <span className="flex items-center gap-1 text-sm text-ink-muted">
              <Timer className="h-4 w-4" aria-hidden /> Takes about 5 minutes
            </span>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {['Free digital storefront', 'Delivery support', 'Reviewed in 24–48 hours'].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> {t}
              </li>
            ))}
          </ul>
          <p className="text-sm text-ink-muted">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-brand-700 hover:underline">
              Sign in
            </Link>{' '}
            ·{' '}
            <Link to="/onboarding/status" className="font-medium text-brand-700 hover:underline">
              Check application status
            </Link>
          </p>
        </div>
        <div className="hidden lg:block" aria-hidden>
          <div className="mx-auto max-w-sm overflow-hidden rounded-2xl border border-line bg-surface shadow-lg">
            <div className="h-32 bg-gradient-to-br from-brand-400/40 to-brand-700/50" />
            <div className="relative px-5 pb-5 pt-10">
              <div className="absolute -top-8 left-5 flex h-16 w-16 items-center justify-center rounded-full border-4 border-surface bg-brand-50">
                <Store className="h-7 w-7 text-brand-700" />
              </div>
              <p className="font-semibold">Your Shop Name</p>
              <p className="text-xs text-emerald-700">Open now · 9:00 AM – 9:00 PM</p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 rounded-md bg-ink/5" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="who-heading">
        <h2 id="who-heading" className="text-xl font-semibold">Who can join</h2>
        <p className="text-sm text-ink-muted">Product sellers, service providers, or both.</p>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {WHO.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-2 rounded-lg border border-line bg-surface p-3 text-sm">
              <Icon className="h-5 w-5 shrink-0 text-brand-700" aria-hidden /> {label}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="why-heading">
        <h2 id="why-heading" className="text-xl font-semibold">Why sell on TheNearByShop</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WHY.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-lg border border-line bg-surface p-4">
              <Icon className="h-6 w-6 text-brand-700" aria-hidden />
              <h3 className="mt-2 text-sm font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-ink-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="how-heading">
        <h2 id="how-heading" className="text-xl font-semibold">How it works</h2>
        <ol className="mt-3 grid gap-3 sm:grid-cols-3">
          {HOW.map((s, i) => (
            <li key={s.title} className="flex gap-3 rounded-lg border border-line bg-surface p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{i + 1}</span>
              <div>
                <p className="text-sm font-semibold">{s.title}</p>
                <p className="mt-0.5 text-sm text-ink-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-5 text-center">{start}</div>
      </section>

      <section aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="text-xl font-semibold">Questions</h2>
        <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
          {FAQ.map((f) => (
            <details key={f.q} className="group p-4">
              <summary className="cursor-pointer text-sm font-medium marker:text-brand-700">{f.q}</summary>
              <p className="mt-2 text-sm text-ink-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
