import DalFloating from '../components/DalFloating';

export const metadata = {
  title: 'Support — Instadal',
  description: 'Get help with your Instadal order. Chat with Dal AI, WhatsApp us, or browse FAQs.',
};

export default function SupportPage() {
  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-2xl mx-auto px-5 py-14">

        {/* header */}
        <div className="mb-10">
          <a href="/" className="inline-block mb-6">
            <img src="/logo.jpeg" alt="Instadal" className="h-14 w-auto object-contain rounded-xl" />
          </a>
          <h1 className="text-3xl font-black text-gray-900">How can we help?</h1>
          <p className="text-gray-500 mt-2">We're here 7am–10pm WAT. Most questions answered in under 2 minutes.</p>
        </div>

        {/* Dal AI chat CTA */}
        <div className="bg-orange-50 border border-orange-100 rounded-2xl p-5 mb-8 flex items-center gap-4">
          <div className="w-12 h-12 bg-orange-500 rounded-full flex items-center justify-center text-white font-black text-lg shrink-0">D</div>
          <div className="flex-1">
            <p className="font-black text-gray-900">Ask Dal AI instantly</p>
            <p className="text-sm text-gray-500">Track your order, find food, ask anything — Dal knows everything about Instadal.</p>
          </div>
          <button
            onClick={() => {
              const btn = document.querySelector<HTMLButtonElement>('[data-dal-toggle]');
              if (btn) btn.click();
            }}
            className="bg-orange-500 text-white text-sm font-black px-4 py-2.5 rounded-xl hover:bg-orange-400 transition-colors shrink-0"
          >
            Chat now
          </button>
        </div>

        {/* contact options */}
        <div className="grid sm:grid-cols-2 gap-3 mb-10">
          <a href={`https://wa.me/${process.env.NEXT_PUBLIC_SUPPORT_PHONE || '2349162316926'}`} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-3 bg-green-50 border border-green-100 rounded-2xl p-4 hover:border-green-300 transition-colors group">
            <div className="w-10 h-10 bg-green-500 rounded-xl flex items-center justify-center shrink-0">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="white"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
            </div>
            <div>
              <p className="font-black text-gray-900 text-sm">WhatsApp Us</p>
              <p className="text-xs text-gray-500">Fast replies, real humans</p>
            </div>
          </a>

          <a href="mailto:support@instadal.ng"
            className="flex items-center gap-3 bg-blue-50 border border-blue-100 rounded-2xl p-4 hover:border-blue-300 transition-colors">
            <div className="w-10 h-10 bg-blue-500 rounded-xl flex items-center justify-center shrink-0">
              <svg width="18" height="18" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            </div>
            <div>
              <p className="font-black text-gray-900 text-sm">Email Support</p>
              <p className="text-xs text-gray-500">support@instadal.ng</p>
            </div>
          </a>
        </div>

        {/* FAQs */}
        <div className="mb-10">
          <h2 className="text-lg font-black text-gray-900 mb-4">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {[
              { q: 'How do I track my order?', a: 'Go to instadal.vercel.app/orders and enter your phone number or order code. You can also ask Dal AI by clicking the orange button at the bottom right.' },
              { q: 'How long does delivery take?', a: 'Most deliveries take 20–45 minutes depending on your location and the vendor. You\'ll receive a WhatsApp update when your rider is on the way.' },
              { q: 'Can I cancel my order?', a: 'Orders can be cancelled within 2 minutes of placing them. After that, contact us on WhatsApp immediately and we\'ll do our best to help.' },
              { q: 'My order was wrong or missing items', a: 'We\'re sorry! Contact us on WhatsApp with your order code and we\'ll sort it out immediately — refund or replacement.' },
              { q: 'How do I pay?', a: 'We accept all Nigerian debit cards, bank transfers, and USSD via Paystack. Payment is 100% secure.' },
              { q: 'Can I schedule a delivery for later?', a: 'Yes! During checkout, you\'ll see an option to schedule your order for a specific time.' },
              { q: 'How do I become a vendor?', a: 'Send us a message on WhatsApp with your business name, location, and menu. We\'ll onboard you within 24 hours.' },
              { q: 'What cities do you deliver to?', a: 'We\'re currently in Awka and expanding fast. Check the homepage for the latest list of active cities.' },
            ].map((faq, i) => (
              <details key={i} className="bg-gray-50 border border-gray-100 rounded-2xl group">
                <summary className="px-5 py-4 cursor-pointer font-bold text-gray-900 text-sm list-none flex items-center justify-between">
                  {faq.q}
                  <span className="text-gray-400 group-open:rotate-180 transition-transform">↓</span>
                </summary>
                <p className="px-5 pb-4 text-sm text-gray-600 leading-relaxed">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>

        <div className="border-t border-gray-100 pt-8 text-center">
          <p className="text-sm text-gray-500">Still need help? The Dal AI button (bottom right) is the fastest way.</p>
          <a href="/" className="mt-3 inline-block text-sm font-black text-orange-600 hover:underline">← Back to Instadal</a>
        </div>
      </div>

      <DalFloating />
    </div>
  );
}
