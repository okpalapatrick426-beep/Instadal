import HomePageClient from './(customer)/homepage_page';

// This file is a SERVER component — Google reads everything rendered here.
// The hidden div below gives the crawler real text to index while the
// client component handles the interactive UI on top.
export default function Page() {
  return (
    <>
      {/* SEO content rendered on the server — visible to Google, hidden from users */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          opacity: 0,
          pointerEvents: 'none',
        }}
      >
        <h1>Instadal – Fast Food &amp; Package Delivery in Nigeria</h1>
        <p>
          Instadal is Nigeria&apos;s fast delivery platform. Order food, groceries,
          packages, fashion, and gadgets delivered to your door. Now serving Awka,
          Lagos, Abuja, Port Harcourt, Enugu, Onitsha, Owerri, Kano, Ibadan,
          Benin City, Kaduna, Warri, Jos, Ilorin, Uyo, Calabar, Abeokuta, and
          more cities across Nigeria.
        </p>
        <ul>
          <li>Food delivery in Nigeria</li>
          <li>Grocery delivery Nigeria</li>
          <li>Same day delivery Awka</li>
          <li>Restaurant delivery Nigeria</li>
          <li>Package delivery Nigeria</li>
          <li>Courier service Nigeria</li>
        </ul>
      </div>

      {/* Interactive client-side homepage */}
      <HomePageClient />
    </>
  );
}
