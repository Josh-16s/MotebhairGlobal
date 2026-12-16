/* =========================================================
   MOTEB GLOBAL HAIR LOUNGE — STORE SETTINGS & PRODUCTS
   This is the only file you need to edit to add products,
   change prices or update contact details.
   ========================================================= */

window.STORE = {
  name: "Moteb Global Hair Lounge",
  // Orders are sent to this address.
  orderEmail: "motebgloballtd@gmail.com",
  // Optional: UK mobile in international format, no "+" or spaces, e.g. "447700900123".
  // Leave empty to hide the WhatsApp buttons.
  whatsapp: "",
  instagram: "",   // e.g. "https://instagram.com/yourhandle"
  tiktok: "",      // e.g. "https://tiktok.com/@yourhandle"
  address: "Ground Floor, Latitude, 5 Nelson Street, Bradford BD1 5AX",
  currency: "GBP",
  deliveryFee: 0,             // UK delivery is free
};

/* Each product:
   id        – short unique name used in the web address
   name      – product name
   category  – used for the shop filters
   price     – starting price (number)
   options   – optional list of choices, each with its own price
   images    – one or more image URLs (put your own files in /assets/img/)
   badge     – optional small label on the card ("New", "Best seller")
   featured  – show on the home page
*/
window.PRODUCTS = [
  {
    id: "rose-moisturising-spray",
    name: "Moteb Rose Moisturising Hair Spray",
    category: "Hair care",
    size: "250ml",
    price: 20,
    images: ["assets/img/rose-spray-single.jpg", "assets/img/rose-spray-duo.jpg", "assets/img/rose-spray.jpg"],
    badge: "Our signature",
    featured: true,
    short: "A lightweight spray to help moisturise, soften and refresh your hair, and enhance its natural shine.",
    description:
      "A lightweight, non-greasy spray with rose flower water, aloe vera and panthenol (Pro-Vitamin B5), designed to moisturise, soften and refresh your hair and enhance its natural shine. For natural hair, locs, braids, protective styles and compatible human-hair wigs.",
    details: [
      "Helps maintain moisture",
      "Leaves hair soft and manageable",
      "Enhances natural shine",
      "Helps reduce breakage caused by dryness",
      "Lightweight and non-greasy",
    ],
    origin: "Developed in the UK. Manufactured in China.",
  },
];
