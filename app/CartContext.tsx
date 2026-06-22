"use client";
import React, { createContext, useContext, useState, useEffect } from 'react';

const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState([]);

  // Hydrate from localStorage on boot — use consistent 'instadal' key
  useEffect(() => {
    try {
      // Fix 26: was using 'instadel_cart' (with E) in some places. Read both keys,
      // prefer instadal, migrate instadel if found.
      const saved = localStorage.getItem('instadal_cart') || localStorage.getItem('instadel_cart');
      if (saved) {
        setCart(JSON.parse(saved));
        // Migrate old key
        localStorage.removeItem('instadel_cart');
      }
    } catch {}
  }, []);

  const addToCart = (item) => {
    const newCart = [...cart, item];
    setCart(newCart);
    localStorage.setItem('instadal_cart', JSON.stringify(newCart));
  };

  const updateCart = (newCart) => {
    setCart(newCart);
    localStorage.setItem('instadal_cart', JSON.stringify(newCart));
  };

  return (
    <CartContext.Provider value={{ cart, addToCart, updateCart }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
