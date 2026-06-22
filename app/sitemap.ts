import { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const cities = [
    'lagos', 'abuja', 'port-harcourt', 'kano', 'ibadan', 'benin-city',
    'kaduna', 'enugu', 'onitsha', 'owerri', 'awka', 'warri', 'jos',
    'ilorin', 'uyo', 'calabar', 'abeokuta', 'aba', 'asaba', 'maiduguri',
    'sokoto', 'zaria', 'akure', 'bauchi', 'yola', 'makurdi', 'lokoja',
    'lafia', 'gombe', 'dutse', 'birnin-kebbi', 'damaturu', 'jalingo',
    'umuahia', 'abakaliki', 'ado-ekiti',
  ];

  return [
    {
      url: 'https://instadal.vercel.app',
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    ...cities.map((city) => ({
      url: `https://instadal.vercel.app/delivery/${city}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ];
}
