// Price ranges of the shop filter. The home screen's "Shop by Budget" opens /shop with ?priceRange=<index into this list>.
export const PRICE_RANGES: { label: string; min: number | null; max: number | null }[] = [
  { label: 'Any Price', min: null, max: null },
  { label: 'Under ₹500', min: null, max: 500 },
  { label: '₹500 – ₹1,000', min: 500, max: 1000 },
  { label: '₹1,000 – ₹2,500', min: 1000, max: 2500 },
  { label: '₹2,500 – ₹5,000', min: 2500, max: 5000 },
  { label: '₹5,000 – ₹10,000', min: 5000, max: 10000 },
  { label: '₹10,000 – ₹25,000', min: 10000, max: 25000 },
  { label: 'Above ₹25,000', min: 25000, max: null },
];
