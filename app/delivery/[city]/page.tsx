const cityData = {
  lagos: { name: 'Lagos', state: 'Lagos State' },
  abuja: { name: 'Abuja', state: 'FCT' },
  'port-harcourt': { name: 'Port Harcourt', state: 'Rivers State' },
  kano: { name: 'Kano', state: 'Kano State' },
  ibadan: { name: 'Ibadan', state: 'Oyo State' },
  'benin-city': { name: 'Benin City', state: 'Edo State' },
  kaduna: { name: 'Kaduna', state: 'Kaduna State' },
  enugu: { name: 'Enugu', state: 'Enugu State' },
  onitsha: { name: 'Onitsha', state: 'Anambra State' },
  owerri: { name: 'Owerri', state: 'Imo State' },
  awka: { name: 'Awka', state: 'Anambra State' },
  warri: { name: 'Warri', state: 'Delta State' },
  jos: { name: 'Jos', state: 'Plateau State' },
  ilorin: { name: 'Ilorin', state: 'Kwara State' },
  uyo: { name: 'Uyo', state: 'Akwa Ibom State' },
  calabar: { name: 'Calabar', state: 'Cross River State' },
  abeokuta: { name: 'Abeokuta', state: 'Ogun State' },
  aba: { name: 'Aba', state: 'Abia State' },
  asaba: { name: 'Asaba', state: 'Delta State' },
  maiduguri: { name: 'Maiduguri', state: 'Borno State' },
  sokoto: { name: 'Sokoto', state: 'Sokoto State' },
  zaria: { name: 'Zaria', state: 'Kaduna State' },
  akure: { name: 'Akure', state: 'Ondo State' },
  bauchi: { name: 'Bauchi', state: 'Bauchi State' },
  yola: { name: 'Yola', state: 'Adamawa State' },
  makurdi: { name: 'Makurdi', state: 'Benue State' },
  lokoja: { name: 'Lokoja', state: 'Kogi State' },
  lafia: { name: 'Lafia', state: 'Nasarawa State' },
  gombe: { name: 'Gombe', state: 'Gombe State' },
  dutse: { name: 'Dutse', state: 'Jigawa State' },
  'birnin-kebbi': { name: 'Birnin Kebbi', state: 'Kebbi State' },
  damaturu: { name: 'Damaturu', state: 'Yobe State' },
  jalingo: { name: 'Jalingo', state: 'Taraba State' },
  umuahia: { name: 'Umuahia', state: 'Abia State' },
  abakaliki: { name: 'Abakaliki', state: 'Ebonyi State' },
  'ado-ekiti': { name: 'Ado Ekiti', state: 'Ekiti State' },
};

export async function generateMetadata({ params }) {
  const city = cityData[params.city];
  if (!city) return {};
  return {
    title: `Food & Package Delivery in ${city.name} – Instadal`,
    description: `Instadal is coming to ${city.name}, ${city.state}. Order food from restaurants, groceries from supermarkets, and send packages — all delivered fast. Join the waitlist today.`,
  };
}

export async function generateStaticParams() {
  return Object.keys(cityData).map((city) => ({ city }));
}

export default function CityPage({ params }) {
  const city = cityData[params.city];

  if (!city) {
    return (
      <div style={{ padding: '60px 24px', textAlign: 'center', fontFamily: 'sans-serif' }}>
        <h1>City not found</h1>
        <a href="/">Back to Instadal</a>
      </div>
    );
  }

  const isLive = params.city === 'awka';

  return (
    <div style={{ fontFamily: 'sans-serif', maxWidth: 640, margin: '0 auto', padding: '60px 24px' }}>
      <a href="/" style={{ color: '#f97316', fontWeight: 700, fontSize: 20, textDecoration: 'none' }}>
        Instadal
      </a>

      <h1 style={{ fontSize: 32, fontWeight: 800, marginTop: 32, lineHeight: 1.2 }}>
        {isLive ? `Fast Delivery in ${city.name}` : `Delivery Coming to ${city.name}`}
      </h1>

      <p style={{ fontSize: 17, color: '#444', marginTop: 16, lineHeight: 1.7 }}>
        {isLive
          ? `Instadal is live in ${city.name}, ${city.state}. Order food from your favourite restaurants, groceries from supermarkets, or send packages — delivered fast to your door.`
          : `Instadal is expanding to ${city.name}, ${city.state} very soon. We deliver food, groceries, packages, fashion, gadgets and more — fast and affordable. Drop your number and be the first to know when we launch in your city.`}
      </p>

      <ul style={{ marginTop: 24, paddingLeft: 20, lineHeight: 2, color: '#333' }}>
        <li>🍔 Food from restaurants</li>
        <li>🛒 Groceries from supermarkets</li>
        <li>📦 Package & courier delivery</li>
        <li>👗 Fashion & gadgets (coming soon)</li>
      </ul>

      {isLive ? (
        <a href="/" style={{
          display: 'inline-block', marginTop: 32, backgroundColor: '#f97316',
          color: '#fff', padding: '14px 32px', borderRadius: 8,
          fontWeight: 700, fontSize: 16, textDecoration: 'none'
        }}>
          Order Now
        </a>
      ) : (
        <a href="/#waitlist" style={{
          display: 'inline-block', marginTop: 32, backgroundColor: '#f97316',
          color: '#fff', padding: '14px 32px', borderRadius: 8,
          fontWeight: 700, fontSize: 16, textDecoration: 'none'
        }}>
          Join Waitlist for {city.name}
        </a>
      )}

      <p style={{ marginTop: 48, fontSize: 13, color: '#999' }}>
        Instadal · Fast delivery across Nigeria · {city.state}
      </p>
    </div>
  );
}
