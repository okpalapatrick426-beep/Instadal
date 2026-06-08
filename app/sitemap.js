export default function sitemap() {
  const cities = [
    'lagos', 'abuja', 'port-harcourt', 'kano', 'ibadan', 'benin-city',
    'kaduna', 'enugu', 'onitsha', 'owerri', 'awka', 'warri', 'jos',
    'ilorin', 'uyo', 'calabar', 'abeokuta', 'aba', 'asaba', 'maiduguri',
    'sokoto', 'zaria', 'akure', 'bauchi', 'yola', 'makurdi', 'lokoja',
    'lafia', 'gombe', 'dutse', 'birnin-kebbi', 'damaturu', 'jalingo',
    'umuahia', 'abakaliki', 'ado-ekiti',
  ];

  const cityPages = cities.map((city) => ({
    url: `https://instadal.vercel.app/delivery/${city}`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: 0.7,
  }));

  return [
    {
      url: 'https://instadal.vercel.app',
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: 'https://instadal.vercel.app/shops',
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    ...cityPages,
  ];
}
