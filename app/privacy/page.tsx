export const metadata = {
  title: 'Privacy Policy — Instadal',
  description: 'How Instadal collects, uses, and protects your personal information.',
};

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-2xl mx-auto px-6 py-16">

        {/* Header */}
        <div className="mb-12">
          <a href="/" className="inline-block mb-8">
            <img src="/logo.jpeg" alt="Instadal" className="h-16 w-auto object-contain rounded-xl" />
          </a>
          <h1 className="text-3xl font-black text-gray-900 mb-2">Privacy Policy</h1>
          <p className="text-sm text-gray-400">Last updated: June 2026</p>
        </div>

        <div className="prose prose-sm max-w-none space-y-8 text-gray-700 leading-relaxed">

          <section>
            <p>
              Instadal ("we", "our", or "us") operates a food and package delivery platform
              serving Nigerian cities. This Privacy Policy explains how we collect, use,
              and protect your personal information when you use our website, mobile app,
              or WhatsApp bot.
            </p>
            <p className="mt-3">
              By using Instadal, you agree to the collection and use of information
              described in this policy.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">1. Information We Collect</h2>
            <div className="space-y-3">
              <div>
                <p className="font-bold text-gray-800">Information you provide:</p>
                <ul className="mt-1 ml-4 space-y-1 list-disc text-sm">
                  <li>Full name and delivery address when placing an order</li>
                  <li>Phone number for order updates and delivery coordination</li>
                  <li>Email address if you contact us for support</li>
                  <li>Payment information processed securely through Paystack</li>
                </ul>
              </div>
              <div>
                <p className="font-bold text-gray-800">Information collected automatically:</p>
                <ul className="mt-1 ml-4 space-y-1 list-disc text-sm">
                  <li>Location data (GPS) to detect your city and calculate delivery fees — only when you grant permission</li>
                  <li>Order history to improve recommendations and personalize your experience</li>
                  <li>Device type and browser for platform compatibility</li>
                  <li>WhatsApp messages sent to our bot, used to process your orders</li>
                </ul>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">2. How We Use Your Information</h2>
            <ul className="ml-4 space-y-1 list-disc text-sm">
              <li>To process and deliver your orders</li>
              <li>To send order confirmations and delivery updates via WhatsApp or SMS</li>
              <li>To calculate delivery fees based on your location</li>
              <li>To personalize your experience (e.g. remembering your favourite meals)</li>
              <li>To improve our platform through anonymised analytics</li>
              <li>To contact you about your orders or account</li>
              <li>To prevent fraud and ensure platform security</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">3. WhatsApp Bot</h2>
            <p className="text-sm">
              When you interact with our WhatsApp bot (+1 555 677-3013), messages you send
              are processed to fulfil your requests (placing orders, tracking deliveries,
              getting support). We store your phone number and order history to provide
              a personalised experience. We do not share your WhatsApp messages with third
              parties except as required to fulfil your order (e.g. notifying your vendor).
            </p>
            <p className="mt-2 text-sm">
              Our WhatsApp integration uses Meta's WhatsApp Business Cloud API. By messaging
              our bot, you also agree to Meta's Terms of Service and Privacy Policy.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">4. Sharing Your Information</h2>
            <p className="text-sm mb-2">We share your information only as necessary:</p>
            <ul className="ml-4 space-y-1 list-disc text-sm">
              <li><strong>Vendors</strong> — receive your name, delivery address, and order details to prepare your food</li>
              <li><strong>Riders</strong> — receive your delivery address and contact number to complete delivery</li>
              <li><strong>Paystack</strong> — processes your payment securely. We do not store your card details</li>
              <li><strong>Meta (WhatsApp)</strong> — messages sent through our WhatsApp bot pass through Meta's infrastructure</li>
            </ul>
            <p className="mt-3 text-sm">
              We do not sell your personal information to third parties.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">5. Location Data</h2>
            <p className="text-sm">
              We request access to your device's GPS to detect your city and calculate accurate
              delivery fees. Location access is optional — you can manually select your city
              instead. We do not track your location in the background or share precise GPS
              coordinates with vendors or riders.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">6. Data Retention</h2>
            <p className="text-sm">
              We retain your order history and account information for as long as your account
              is active or as needed to provide services. You may request deletion of your
              data by contacting us at the address below. WhatsApp message logs are retained
              for up to 90 days for support and compliance purposes.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">7. Security</h2>
            <p className="text-sm">
              We use industry-standard security measures including encrypted connections (HTTPS),
              secure database access controls, and tokenised payment processing via Paystack.
              No method of transmission over the internet is 100% secure, but we take all
              reasonable steps to protect your data.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">8. Children's Privacy</h2>
            <p className="text-sm">
              Instadal is not directed at children under 13. We do not knowingly collect
              personal information from children. If you believe a child has provided us
              with personal information, please contact us and we will delete it.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">9. Your Rights</h2>
            <p className="text-sm mb-2">You have the right to:</p>
            <ul className="ml-4 space-y-1 list-disc text-sm">
              <li>Access the personal information we hold about you</li>
              <li>Request correction of inaccurate information</li>
              <li>Request deletion of your data</li>
              <li>Withdraw consent for location access at any time in your device settings</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">10. Changes to This Policy</h2>
            <p className="text-sm">
              We may update this Privacy Policy from time to time. We will notify you of
              significant changes by posting the new policy on this page with an updated
              date. Continued use of Instadal after changes means you accept the updated policy.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-black text-gray-900 mb-3">11. Contact Us</h2>
            <p className="text-sm">
              If you have questions about this Privacy Policy or your personal data, contact us:
            </p>
            <div className="mt-3 bg-gray-50 rounded-xl p-4 text-sm space-y-1">
              <p><span className="font-bold">Platform:</span> Instadal</p>
              <p><span className="font-bold">WhatsApp:</span> +234 916 231 6926</p>
              <p><span className="font-bold">Website:</span> https://instadal.vercel.app</p>
              <p><span className="font-bold">Location:</span> Awka, Anambra State, Nigeria</p>
            </div>
          </section>

        </div>

        <div className="mt-12 pt-8 border-t border-gray-100 flex items-center justify-between">
          <a href="/" className="text-sm font-black text-orange-600 hover:underline">
            ← Back to Instadal
          </a>
          <p className="text-xs text-gray-400">© 2026 Instadal. All rights reserved.</p>
        </div>

      </div>
    </div>
  );
}
