"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../../CartContext';

const DELIVERY_FEE = 700;

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, updateCart } = useCart();
  const [isLoading, setIsLoading] = useState(false);
  const [city, setCity] = useState('Port Harcourt');
  const [form, setForm] = useState({ name: '', email: '', phone: '', address: '' });
  const [formErrors, setFormErrors] = useState({});

  // Load saved city and customer details
  useEffect(() => {
    const savedCity = localStorage.getItem('instadal_city');
    if (savedCity) setCity(savedCity);
    const savedDetails = localStorage.getItem('instadal_customer_details');
    if (savedDetails) {
      try { setForm(JSON.parse(savedDetails)); } catch {}
    }
  }, []);

  const parsePrice = (price) => {
    if (typeof price === 'number') return price;
    if (!price) return 0;
    return parseFloat(price.toString().replace(/[^0-9.]/g, '')) || 0;
  };

  const groupedCart = cart.reduce((acc, item) => {
    const found = acc.find(i => i.id === item.id);
    if (found) { found.quantity += 1; }
    else { acc.push({ ...item, quantity: 1 }); }
    return acc;
  }, []);

  const subtotal = groupedCart.reduce((t, i) => t + parsePrice(i.price) * i.quantity, 0);
  const total = subtotal + DELIVERY_FEE;

  const handleDecreaseItem = (itemId) => {
    const index = [...cart].reverse().findIndex(i => i.id === itemId);
    if (index === -1) return;
    const realIndex = cart.length - 1 - index;
    updateCart(cart.filter((_, i) => i !== realIndex));
  };

  const handleIncreaseItem = (item) => {
    updateCart([...cart, { ...item }]);
  };

  const handleRemoveItem = (itemId) => {
    updateCart(cart.filter(i => i.id !== itemId));
  };

  const validateForm = () => {
    const errors = {};
    if (!form.name.trim()) errors.name = 'Enter your name';
    if (!form.email.trim() || !/\S+@\S+\.\S+/.test(form.email)) errors.email = 'Enter a valid email';
    if (!form.phone.trim() || form.phone.length < 10) errors.phone = 'Enter a valid phone number';
    if (!form.address.trim()) errors.address = 'Enter your delivery address';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleProceedToPayment = async () => {
    if (!validateForm() || isLoading) return;
    setIsLoading(true);

    // Save customer details for next time
    localStorage.setItem('instadal_customer_details', JSON.stringify({ name: form.name, email: form.email, phone: form.phone, address: '' }));

    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email,
          amount: total * 100,
          customerName: form.name,
          customerPhone: form.phone,
          deliveryAddress: form.address,
          city,
          cartItems: groupedCart,
        }),
      });

      const data = await response.json();

      if (data.status) {
        // Save pending order to localStorage for pickup after redirect
        localStorage.setItem('instadal_pending_order', JSON.stringify({
          reference: data.data.reference,
          customerName: form.name,
          customerEmail: form.email,
          customerPhone: form.phone,
          deliveryAddress: form.address,
          city,
          items: groupedCart,
          subtotal,
          deliveryFee: DELIVERY_FEE,
          total,
        }));
        updateCart([]);
        window.location.href = data.data.authorization_url;
      } else {
        alert('Payment initiation failed: ' + (data.message || 'Check your API keys'));
        setIsLoading(false);
      }
    } catch (err) {
      alert('Something went wrong. Please try again.');
      setIsLoading(false);
    }
  };

  const inputClass = (field) =>
    'w-full bg-gray-50 border rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/30 text-gray-900 placeholder-gray-400 ' +
    (formErrors[field] ? 'border-red-300 bg-red-50/30' : 'border-gray-200');

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40 px-4 py-4 flex items-center gap-3 max-w-[600px] mx-auto w-full">
        <button onClick={() => router.back()} className="text-gray-400 font-black text-xs bg-gray-50 px-3 py-1.5 rounded-xl hover:text-gray-900 transition-colors">← Back</button>
        <h1 className="font-black text-sm text-gray-950">Secure Checkout</h1>
      </header>

      <main className="max-w-[600px] mx-auto px-4 py-5 space-y-4">
        {/* Order Items */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h2 className="font-black text-xs uppercase tracking-wider text-gray-400 mb-4">Your Order</h2>
          {groupedCart.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm font-bold text-gray-400">Your basket is empty.</p>
              <button onClick={() => router.push('/')} className="mt-3 text-xs font-black text-orange-600">Browse Outlets →</button>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedCart.map(item => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 last:border-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-gray-900 truncate">{item.name}</p>
                    <p className="text-[10px] text-gray-400 font-medium">₦{parsePrice(item.price).toLocaleString()} each</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => handleDecreaseItem(item.id)} className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 font-black text-sm flex items-center justify-center">−</button>
                    <span className="text-xs font-black text-gray-900 w-4 text-center">{item.quantity}</span>
                    <button onClick={() => handleIncreaseItem(item)} className="w-6 h-6 rounded-full bg-orange-50 text-orange-600 font-black text-sm flex items-center justify-center">+</button>
                  </div>
                  <span className="text-xs font-black text-gray-900 w-16 text-right">₦{(parsePrice(item.price) * item.quantity).toLocaleString()}</span>
                  <button onClick={() => handleRemoveItem(item.id)} className="text-gray-300 hover:text-red-400 transition-colors font-black">✕</button>
                </div>
              ))}
              <div className="pt-3 space-y-2">
                <div className="flex justify-between text-xs text-gray-500 font-medium">
                  <span>Subtotal</span><span>₦{subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 font-medium">
                  <span>Delivery Fee</span><span>₦{DELIVERY_FEE.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-gray-950 pt-2 border-t border-dashed border-gray-200">
                  <span>Total</span>
                  <span className="text-orange-600">₦{total.toLocaleString()}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Delivery Details */}
        {groupedCart.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-4">
            <h2 className="font-black text-xs uppercase tracking-wider text-gray-400">Delivery Details</h2>
            <div className="space-y-3">
              <div>
                <input type="text" placeholder="Full name" value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass('name')} />
                {formErrors.name && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.name}</p>}
              </div>
              <div>
                <input type="email" placeholder="Email address (for receipt)" value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })} className={inputClass('email')} />
                {formErrors.email && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.email}</p>}
              </div>
              <div>
                <input type="tel" placeholder="Phone number (e.g. 08012345678)" value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })} className={inputClass('phone')} />
                {formErrors.phone && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.phone}</p>}
              </div>
              <div>
                <textarea placeholder="Delivery address (street, area, nearest landmark)"
                  value={form.address} onChange={e => setForm({ ...form, address: e.target.value })}
                  rows={2} className={inputClass('address') + ' resize-none'} />
                {formErrors.address && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.address}</p>}
              </div>
            </div>
          </div>
        )}

        {groupedCart.length > 0 && (
          <button onClick={handleProceedToPayment} disabled={isLoading}
            className={'w-full text-white font-black py-4 px-4 rounded-2xl transition-all text-sm flex items-center justify-center gap-2 ' + (isLoading ? 'bg-orange-400 cursor-not-allowed' : 'bg-orange-600 hover:bg-orange-700')}>
            {isLoading ? (
              <>
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                </svg>
                Connecting to Paystack...
              </>
            ) : '🔒 Pay ₦' + total.toLocaleString() + ' Securely'}
          </button>
        )}
      </main>
    </div>
  );
}