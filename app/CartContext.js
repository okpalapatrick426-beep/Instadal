"use client";
import React, { createContext, useContext, useState, useEffect } from 'react';

const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);

  // Hydrate states from local storage persistence layers on boot
  useEffect(() => {
    const savedCart = localStorage.getItem('instadel_cart');
    const savedOrders = localStorage.getItem('instadel_orders_history');
    if (savedCart) setCart(JSON.parse(savedCart));
    if (savedOrders) setOrders(JSON.parse(savedOrders));
  }, []);

  // Add item to cart and sync to localStorage
  const addToCart = (item) => {
    const newCart = [...cart, item];
    setCart(newCart);
    localStorage.setItem('instadel_cart', JSON.stringify(newCart));
  };

  // Full cart replacement (used by checkout clear, etc.)
  const updateCart = (newCart) => {
    setCart(newCart);
    localStorage.setItem('instadel_cart', JSON.stringify(newCart));
  };

  // PRODUCTION FUNCTIONAL METHOD: Converts basket rows into real live tracking order records
  const convertBasketToLiveOrder = (merchantName, totalAmount, deliveryAddress) => {
    if (cart.length === 0) return null;

    // Group items so summary reads "2x Whopper Meal" not "1x, 1x"
    const grouped = cart.reduce((acc, item) => {
      const found = acc.find(i => i.id === item.id);
      if (found) { found.quantity += 1; } else { acc.push({ ...item, quantity: 1 }); }
      return acc;
    }, []);

    const itemsSummary = grouped.map(item => `${item.quantity}x ${item.name}`).join(', ');
    const uniqueOrderId = `INS-${Math.floor(1000 + Math.random() * 9000)}-PH`;

    const newOrderRecord = {
      id: uniqueOrderId,
      merchantName: merchantName,
      itemsSummary: itemsSummary,
      totalCost: totalAmount + 700, // Cost plus baseline logistics margin
      address: deliveryAddress || "Apara Link Road, Port Harcourt",
      createdAt: new Date().toLocaleDateString('en-GB'),
      statusIndex: 1,
      riderName: "Chinedu O.",
      riderPhone: "+2348031112222"
    };

    const updatedOrdersQueue = [newOrderRecord, ...orders];
    setOrders(updatedOrdersQueue);
    localStorage.setItem('instadel_orders_history', JSON.stringify(updatedOrdersQueue));
    
    // Wipe out checkout cart basket cleanly upon confirmation
    updateCart([]);
    return uniqueOrderId;
  };

  return (
    <CartContext.Provider value={{ cart, addToCart, updateCart, orders, setOrders, convertBasketToLiveOrder }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}