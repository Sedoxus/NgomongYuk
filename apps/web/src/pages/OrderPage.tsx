import React from 'react';

// Structured Menu Data for easy maintenance
const menuCategories = [
  {
    category: 'AYAM & UTAMA',
    items: [
      { id: 1, name: '1 pc Ayam Goreng', price: 18000, img: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=400&q=80' },
      { id: 2, name: '2 pc Ayam Goreng', price: 32000, img: 'https://images.unsplash.com/photo-1569058242253-92a9c755a0ec?auto=format&fit=crop&w=400&q=80' },
      { id: 3, name: 'Paket Nasi + Ayam', price: 25000, img: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=400&q=80' },
    ]
  },
  {
    category: 'BURGER',
    items: [
      { id: 4, name: 'Cheeseburger', price: 28000, img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&q=80' },
      { id: 5, name: 'Beef Burger Deluxe', price: 35000, img: 'https://images.unsplash.com/photo-1586190848861-99aa4a171e90?auto=format&fit=crop&w=400&q=80' },
      { id: 6, name: 'Chicken Burger', price: 26000, img: 'https://images.unsplash.com/photo-1615297928064-24977384d0da?auto=format&fit=crop&w=400&q=80' },
    ]
  },
  {
    category: 'SNACK & SIDES',
    items: [
      { id: 7, name: 'Chicken Nugget (6pc)', price: 18000, stockWarning: 'Sisa 2', img: 'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=400&q=80' },
      { id: 8, name: 'French Fries', price: 15000, img: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=400&q=80' },
    ]
  },
  {
    category: 'MINUMAN & REFRESHMENT',
    items: [
      { id: 9, name: 'Coca-Cola', price: 10000, img: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=400&q=80' },
      { id: 10, name: 'Fanta Orange', price: 10000, img: 'https://images.unsplash.com/photo-1624517452488-04869289c4ca?auto=format&fit=crop&w=400&q=80' },
      { id: 11, name: 'Ice Lemon Tea', price: 12000, img: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=400&q=80' },
      { id: 12, name: 'Air Mineral', price: 6000, img: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?auto=format&fit=crop&w=400&q=80' },
    ]
  }
];

export function OrderPage() {
  const mockCart = [
    { id: 2, qty: 2, name: 'Ayam 2 pc', note: 'pedas', price: 64000 },
    { id: 7, qty: 1, name: 'Chicken Nugget (6pc)', note: 'Hanya tersisa 2', price: 18000, warning: true },
    { id: 9, qty: 1, name: 'Coca-Cola', note: 'dingin', price: 10000 }
  ];

  return (
    <div className="flex h-screen bg-gray-100 text-gray-800 font-sans">
      
      {/* LEFT PANE: MENU GRID */}
      <div className="flex-1 p-6 overflow-y-auto space-y-8">
        {menuCategories.map((group) => (
          <section key={group.category}>
            <h2 className="text-lg font-black text-gray-700 mb-4 tracking-wider uppercase border-b border-gray-200 pb-2">
              {group.category}
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
              {group.items.map((item) => (
                <div 
                  key={item.id} 
                  className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden relative flex flex-col hover:shadow-md hover:border-red-300 transition group"
                >
                  {/* Clean Badge Identification */}
                  <span className="absolute top-2 left-2 z-10 bg-red-600 text-white text-xs font-black px-2.5 py-1 rounded-md shadow-md border border-red-700">
                    No. {item.id}
                  </span>

                  {/* Menu Image */}
                  <div className="w-full h-32 bg-gray-100 overflow-hidden">
                    <img 
                      src={item.img} 
                      alt={item.name} 
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300" 
                    />
                  </div>

                  {/* Card Body */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="font-bold text-gray-800 leading-snug">{item.name}</p>
                      {item.stockWarning && (
                        <div className="mt-1">
                          <span className="text-[10px] text-orange-700 font-bold bg-orange-100 px-2 py-0.5 rounded border border-orange-200">
                            {item.stockWarning}
                          </span>
                        </div>
                      )}
                    </div>
                    <p className="text-sm font-extrabold text-red-600 mt-2">
                      Rp {item.price.toLocaleString('id-ID')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* RIGHT PANE: CART & ASR SUMMARY */}
      <div className="w-96 bg-white border-l border-gray-200 flex flex-col shadow-2xl z-10">
        
        {/* Live ASR Status */}
        <div className="p-4 border-b border-gray-200 bg-gray-50">
          <div className="flex items-center text-red-600 font-bold mb-2 text-sm">
            <span className="mr-2 animate-pulse text-xs">🔴</span> Live Voice Recognition
          </div>
          <div className="bg-white p-3 rounded-lg text-xs font-mono text-gray-700 border border-gray-200 shadow-inner">
            "nomor dua dua, pedas, nomor tujuh satu, sama nomor sembilan..."
          </div>
        </div>

        {/* Cart List */}
        <div className="flex-1 overflow-y-auto p-4">
          <h3 className="text-xs font-extrabold text-gray-400 mb-3 tracking-widest uppercase">
            Ringkasan Pesanan
          </h3>
          
          {mockCart.map((item) => (
            <div 
              key={item.id} 
              className={`flex p-3 rounded-xl border mb-2.5 ${
                item.warning ? 'bg-orange-50 border-orange-200' : 'bg-white border-gray-200 shadow-sm'
              }`}
            >
               <span className="bg-red-600 text-white font-extrabold px-2 py-1 rounded-md h-fit mr-3 text-xs shadow-sm">
                 No. {item.id}
               </span>
               <div className="flex-1">
                 <p className="font-bold text-sm text-gray-800">{item.qty} × {item.name}</p>
                 <p className="text-xs text-gray-500 mt-0.5">{item.note}</p>
               </div>
               <div className="font-extrabold text-sm text-gray-800">
                 Rp {item.price.toLocaleString('id-ID')}
               </div>
            </div>
          ))}

          {/* AI Feedback Prompt */}
          <div className="mt-4 p-3 bg-red-50 text-red-800 text-xs rounded-xl border border-red-100 flex items-start gap-2">
             <span className="font-bold text-red-600">AI:</span>
             <span>Oke, nomor 2 dua pedas, nomor 7 satu, dan Coca-Cola. Ada tambahan lagi?</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-5 border-t border-gray-200 bg-gray-50">
          <div className="flex justify-between items-end mb-4">
            <span className="text-gray-500 font-bold text-sm">Total</span>
            <span className="text-2xl font-black text-red-600">Rp 92.000</span>
          </div>
          <div className="flex gap-2">
            <button className="flex-1 bg-red-600 text-white font-bold py-3 rounded-xl shadow-md hover:bg-red-700 active:scale-95 transition-all text-sm">
              Konfirmasi & Kirim
            </button>
            <button className="px-4 bg-white border-2 border-gray-200 text-gray-700 rounded-xl shadow-sm font-bold hover:bg-gray-100 active:scale-95 transition-all text-xs">
              Panggil<br/>Bantuan
            </button>
          </div>
        </div>
        
      </div>
    </div>
  );
}