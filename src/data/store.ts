// Structural reference constants & pure formatting utilities only (no dummy/mock data)

export const COUNTRIES: string[] = [
  'Indonesia',
  'Malaysia',
  'Thailand',
  'Vietnam',
  'Filipina',
];

export const CATEGORY_LABELS_ID: Record<string, string> = {
  "Womenswear & Underwear": "Pakaian & Pakaian Dalam Wanita",
  "Phones & Electronics": "Telepon & Elektronik",
  "Fashion Accessories": "Aksesoris Fashion",
  "Menswear & Underwear": "Pakaian & Pakaian Dalam Pria",
  "Home Supplies": "Perlengkapan Rumah",
  "Beauty & Personal Care": "Perawatan & Kecantikan",
  "Shoes": "Sepatu",
  "Sports & Outdoor": "Olahraga & Outdoor",
  "Luggage & Bags": "Koper & Tas",
  "Toys & Hobbies": "Mainan & Hobi",
  "Automotive & Motorcycle": "Mobil & Sepeda Motor",
  "Kids' Fashion": "Fashion Anak",
  "Kitchenware": "Peralatan Dapur",
  "Computers & Office Equipment": "Komputer & Peralatan Kantor",
  "Baby & Maternity": "Bayi & Persalinan",
  "Tools & Hardware": "Alat & Perangkat Keras",
  "Textiles & Soft Furnishings": "Tekstil & Soft Furnishing",
  "Pet Supplies": "Perlengkapan Hewan Peliharaan",
  "Home Improvement": "Perbaikan Rumah",
  "Food & Beverages": "Makanan & Minuman",
  "Muslim Fashion": "Fashion Muslim",
  "Books, Magazines & Audio": "Buku, Majalah, & Audio",
  "Household Appliances": "Peralatan Rumah Tangga",
  "Health": "Kesehatan",
  "Furniture": "Furnitur",
  "Jewelry Accessories & Derivatives": "Aksesori Perhiasan & Turunannya",
  "Collectibles": "Koleksi",
  "Pre-Owned": "Bekas Pakai",
  "Bookings & Vouchers": "Pemesanan & Voucher",
  "Virtual Products": "Produk Virtual",
};

export const DEFAULT_CATEGORY_TREE: Record<string, Record<string, string[]>> = {
  "Womenswear & Underwear": {
    "Women's Underwear": ["Bra", "Celana Dalam", "Set Lingerie", "Korset & Shapewear", "Tank Top Dalam"],
    "Women's Suits & Sets": ["Setelan Celana", "Setelan Rok", "One Set Rajut", "Blazer Set"],
    "Women's Dresses": ["Dress Casual", "Dress Pesta", "Midi Dress", "Maxi Dress"],
    "Women's Tops": ["Kaos", "Blouse", "Kemeja", "Cardigan & Sweater", "Crop Top", "Jaket & Outer"],
    "Women's Sleepwear & Loungewear": ["Piyama Set", "Daster", "Gaun Tidur", "Homewear"],
    "Women's Bottoms": ["Celana Kulot", "Jeans", "Rok", "Legging", "Celana Pendek"],
    "Women's Special Clothing": ["Seragam", "Kostum", "Pakaian Tradisional", "Baju Couple"],
  },
  "Phones & Electronics": {
    "Mobile Phone Accessories": ["Casing HP", "Charger & Kabel", "Powerbank", "Tempered Glass", "Holder HP"],
    "Audio & Video": ["TWS & Earphone", "Headphone", "Speaker Bluetooth", "Mikrofon", "Proyektor & TV Box"],
    "Smart & Wearable Devices": ["Smartwatch", "Smartband", "Kacamata Pintar", "Smart Tag"],
    "Cameras & Photography": ["Kamera Digital", "Action Cam", "Tripod & Tongsis", "Ring Light", "Kartu Memori Kamera"],
    "Universal Accessories": ["Baterai", "Stop Kontak USB", "Cooling Fan", "Kabel Organizer"],
    "Gaming & Consoles": ["Gamepad", "Konsol Retro", "Aksesoris Konsol", "Trigger & Finger Sleeve"],
    "Phones & Tablets": ["Smartphone", "Tablet", "HP Fitur"],
    "Tablet & Computer Accessories": ["Case Tablet", "Stylus Pen", "Keyboard Tablet", "Stand Tablet"],
    "Refurbished Electronics": ["HP Refurbished", "Laptop Refurbished", "Audio Refurbished"],
    "Education Devices": ["Kamus Elektronik", "Tablet Belajar Anak", "Writing Pad LCD", "Pena Pintar"],
  },
  "Fashion Accessories": {
    "Eyewear": ["Kacamata Hitam", "Frame Kacamata", "Kacamata Anti Radiasi", "Softlens & Perawatannya"],
    "Hair Accessories": ["Jepit Rambut", "Bando", "Ikat Rambut", "Pita"],
    "Costume Jewelry & Accessories": ["Kalung", "Gelang", "Anting", "Cincin", "Bros"],
    "Hair Extensions & Wigs": ["Wig", "Hair Clip Extension", "Poni Palsu"],
    "Clothes Accessories": ["Ikat Pinggang", "Topi", "Dasi", "Sarung Tangan", "Kaos Kaki Fashion"],
    "Fashion Watches & Accessories": ["Jam Tangan Pria", "Jam Tangan Wanita", "Jam Couple", "Strap Jam"],
    "Dressmaking Fabrics": ["Kain Katun", "Kain Batik", "Kain Brokat", "Kain Satin"],
    "Wedding Accessories": ["Aksesoris Pengantin", "Hantaran", "Souvenir Pernikahan"],
  },
  "Menswear & Underwear": {
    "Men's Tops": ["Kaos", "Kemeja", "Polo Shirt", "Hoodie & Sweater", "Jaket"],
    "Men's Bottoms": ["Jeans", "Celana Chino", "Celana Cargo", "Celana Pendek", "Jogger"],
    "Men's Suits & Sets": ["Jas", "Blazer", "Setelan Kasual"],
    "Men's Underwear & Socks": ["Celana Dalam", "Boxer", "Singlet", "Kaos Kaki"],
    "Men's Sleepwear & Loungewear": ["Piyama", "Sarung Santai", "Homewear"],
    "Men's Special Occasion Clothing": ["Batik Pria", "Seragam", "Kostum"],
  },
  "Home Supplies": {
    "Home Care Supplies": ["Sabun Cuci Piring", "Pembersih Lantai", "Pengharum Ruangan", "Anti Nyamuk & Hama", "Tisu"],
    "Bathroom Supplies": ["Rak Kamar Mandi", "Shower Set", "Keset", "Dispenser Sabun"],
    "Home Organizers": ["Kotak Penyimpanan", "Rak Serbaguna", "Gantungan Dinding", "Vacuum Bag"],
    "Home Decor": ["Stiker Dinding", "Lampu Hias", "Jam Dinding", "Tanaman Artifisial", "Cermin"],
    "Festive & Party Supplies": ["Balon", "Dekorasi Ulang Tahun", "Dekorasi Lebaran", "Kado & Kemasan"],
    "Laundry Tools & Accessories": ["Jemuran", "Hanger", "Laundry Bag", "Penghilang Bulu Baju"],
    "Miscellaneous Home": ["Payung", "Jas Hujan", "Peralatan Serbaguna"],
  },
  "Beauty & Personal Care": {
    "Hand & Foot Care": ["Hand Cream", "Perawatan Kuku", "Foot Mask", "Alat Pedikur"],
    "Eye & Ear Care": ["Eye Mask", "Tetes Mata", "Pembersih Telinga"],
    "Personal Care Appliances": ["Hair Dryer", "Catokan", "Alat Cukur", "Face Massager", "Sikat Gigi Elektrik"],
    "Makeup": ["Lip Tint & Lipstik", "Cushion & Foundation", "Bedak", "Maskara & Eyeliner", "Blush On"],
    "Skincare": ["Serum", "Moisturizer", "Sunscreen", "Facial Wash", "Toner", "Masker Wajah"],
    "Haircare & Styling": ["Shampoo", "Conditioner", "Hair Serum", "Pewarna Rambut", "Pomade"],
    "Nasal & Oral Care": ["Pasta Gigi", "Sikat Gigi", "Mouthwash", "Pemutih Gigi", "Inhaler"],
    "Bath & Body Care": ["Sabun Mandi", "Body Lotion", "Body Scrub", "Deodoran"],
    "Fragrance": ["Parfum Wanita", "Parfum Pria", "Parfum Unisex", "Body Mist"],
    "Special Personal Care": ["Perawatan Jerawat Tubuh", "Pencerah Area Lipatan", "Perawatan Bekas Luka"],
    "Men's Care": ["Facial Wash Pria", "Perawatan Jenggot", "Skincare Pria"],
    "Feminine Care": ["Pembalut", "Pantyliner", "Menstrual Cup", "Pembersih Kewanitaan"],
  },
  "Shoes": {
    "Shoe Accessories": ["Insole", "Tali Sepatu", "Pembersih Sepatu", "Rak Sepatu"],
    "Women's Shoes": ["Sneakers", "Heels", "Flat Shoes", "Sandal", "Boots"],
    "Men's Shoes": ["Sneakers", "Pantofel", "Sandal", "Boots", "Slip On"],
  },
  "Sports & Outdoor": {
    "Sports & Outdoor Accessories": ["Botol Minum Olahraga", "Tas Olahraga", "Pelindung Lutut", "Handuk Olahraga"],
    "Sport & Outdoor Clothing": ["Jersey", "Legging Olahraga", "Sport Bra", "Jaket Outdoor"],
    "Fitness": ["Dumbbell", "Matras Yoga", "Resistance Band", "Alat Perut", "Treadmill"],
    "Swimwear, Surfwear & Wetsuits": ["Baju Renang Wanita", "Baju Renang Muslimah", "Celana Renang", "Kacamata Renang"],
    "Sports Footwear": ["Sepatu Lari", "Sepatu Futsal", "Sepatu Bola", "Sepatu Badminton"],
    "Camping & Hiking": ["Tenda", "Sleeping Bag", "Carrier", "Kompor Portable", "Headlamp"],
    "Ball Sports": ["Sepak Bola", "Futsal", "Basket", "Voli", "Badminton"],
    "Water Sports": ["Alat Snorkeling", "Pelampung", "Peralatan Selam"],
    "Leisure & Outdoor Recreation Equipment": ["Sepeda", "Skuter", "Skateboard", "Alat Pancing"],
    "Winter Sports": ["Jaket Salju", "Sarung Tangan Ski", "Penghangat"],
    "Fan Shop": ["Jersey Klub", "Merchandise Tim", "Syal Suporter"],
    "Lawn Games": ["Lempar Gelang", "Bowling Mini", "Panahan Mainan"],
  },
  "Luggage & Bags": {
    "Women's Bags": ["Tas Selempang", "Tote Bag", "Ransel Wanita", "Clutch", "Dompet Wanita"],
    "Men's Bags": ["Sling Bag", "Ransel Pria", "Dompet Pria", "Waist Bag"],
    "Functional Bags": ["Tas Laptop", "Tas Bekal", "Tas Sekolah", "Tas Kosmetik"],
    "Luggage & Travel Bags": ["Koper Kabin", "Koper Besar", "Duffel Bag", "Organizer Travel"],
    "Bag Accessories": ["Gantungan Tas", "Tali Tas", "Organizer Tas", "Cover Koper"],
  },
  "Toys & Hobbies": {
    "Classic & Novelty Toys": ["Fidget Toys", "Slime & Squishy", "Mainan Tradisional"],
    "Dolls & Stuffed Toys": ["Boneka Plush", "Boneka Karakter", "Rumah Boneka"],
    "Games & Puzzles": ["Puzzle", "Board Game", "Kartu Permainan", "Rubik"],
    "Sports & Outdoor Play": ["Mainan Air", "Gelembung Sabun", "Layangan", "Perosotan Mini"],
    "Educational Toys": ["Mainan Montessori", "Balok Susun", "Flashcard", "Mainan Sains"],
    "DIY": ["Diamond Painting", "Paint by Number", "Rajut & Kerajinan", "Miniatur Rakit"],
    "Electric & Remote Control Toys": ["Mobil RC", "Drone Mainan", "Robot"],
    "Musical Instruments & Accessories": ["Gitar & Ukulele", "Keyboard & Piano", "Alat Tiup", "Senar & Aksesoris"],
  },
  "Automotive & Motorcycle": {
    "Car Interior Accessories": ["Parfum Mobil", "Sarung Jok", "Karpet Mobil", "Organizer Mobil"],
    "Car Washing & Maintenance": ["Water Gun & Snow Foam", "Sabun Mobil", "Kain Microfiber", "Wax & Poles"],
    "Car Repair Tools": ["Dongkrak", "Kompresor Ban", "Jumper Aki", "Scanner OBD"],
    "Car Electronics": ["Dashcam", "Head Unit", "Charger Mobil", "Kamera Mundur"],
    "Car Lights": ["Lampu LED Utama", "Lampu Kabut", "Lampu Kolong"],
    "Car Exterior Accessories": ["Stiker Mobil", "Cover Mobil", "Talang Air", "Wiper"],
    "Motorcycle Accessories": ["Helm", "Jaket Motor", "Sarung Tangan", "Holder HP Motor", "Box Motor"],
    "Quads, Motorhomes & Boats": ["Aksesoris ATV", "Aksesoris Campervan", "Aksesoris Perahu"],
    "Auto Replacement Parts": ["Filter", "Kampas Rem", "Busi", "Aki"],
    "Motorcycle Parts": ["Knalpot", "Ban & Velg", "Kampas & Rantai", "Lampu Motor", "Spion"],
  },
  "Kids' Fashion": {
    "Girls' Footwear": ["Sepatu Sekolah", "Sandal", "Sneakers"],
    "Boys' Clothes": ["Kaos", "Kemeja", "Celana", "Setelan"],
    "Girls' Clothes": ["Dress", "Atasan", "Rok & Celana", "Setelan"],
    "Kids' Fashion Accessories": ["Topi", "Kacamata", "Jepit & Bando", "Kaos Kaki"],
    "Boys' Footwear": ["Sepatu Sekolah", "Sandal", "Sneakers"],
  },
  "Kitchenware": {
    "Drinkware": ["Tumbler", "Botol Minum", "Gelas & Mug", "Teko"],
    "Kitchen Utensils & Gadgets": ["Spatula", "Chopper", "Parutan & Peeler", "Wadah Bumbu", "Timbangan Dapur"],
    "Bakeware": ["Loyang", "Cetakan Kue", "Mixer Manual", "Spuit"],
    "Kitchen Knives": ["Pisau Dapur", "Set Pisau", "Talenan", "Pengasah"],
    "Cookware": ["Wajan Anti Lengket", "Panci", "Panci Presto", "Kukusan"],
    "Bar & Wine Utensils": ["Shaker", "Pembuka Botol", "Rak Gelas"],
    "Cutlery & Tableware": ["Sendok & Garpu", "Piring", "Mangkuk", "Kotak Makan"],
    "Barbecue": ["Panggangan", "Arang", "Alat BBQ"],
    "Tea & Coffeeware": ["French Press", "V60 Dripper", "Grinder Kopi", "Set Teh"],
  },
  "Computers & Office Equipment": {
    "Office Stationery & Supplies": ["Pulpen & Pensil", "Buku Catatan", "Sticky Notes", "Alat Lukis", "Label & Lakban"],
    "Data Storage & Software": ["Flashdisk", "Hardisk Eksternal", "SSD", "Software"],
    "Computer Accessories": ["Mouse", "Keyboard", "Webcam", "Mousepad", "Cooling Pad"],
    "Office Equipment": ["Printer", "Mesin Label Thermal", "Laminator", "Mesin Hitung Uang"],
    "Desktop & Laptop Components": ["RAM", "VGA", "Prosesor", "Casing & PSU"],
    "Network Components": ["Router", "Modem", "Kabel LAN", "WiFi Extender"],
    "Desktop Computers, Laptops & Tablets": ["Laptop", "PC Desktop", "Mini PC", "Monitor"],
  },
  "Baby & Maternity": {
    "Baby Care & Health": ["Popok", "Tisu Basah", "Skincare Bayi", "Termometer Bayi"],
    "Baby Clothing & Shoes": ["Jumper", "Setelan Bayi", "Bedong", "Sepatu Bayi"],
    "Baby Furniture": ["Box Bayi", "Kasur Bayi", "High Chair"],
    "Maternity Supplies": ["Baju Hamil", "Korset Pasca Melahirkan", "Bantal Hamil", "Stretch Mark Care"],
    "Baby Toys": ["Rattle & Teether", "Playmat", "Mainan Gantung"],
    "Baby Safety": ["Pengaman Sudut", "Pagar Bayi", "Monitor Bayi"],
    "Baby Travel Gear": ["Stroller", "Gendongan", "Car Seat", "Tas Popok"],
    "Baby Fashion Accessories": ["Topi Bayi", "Bandana", "Kaos Kaki Bayi", "Slabber"],
    "Nursing & Feeding": ["Botol Susu", "Pompa ASI", "Sterilizer", "Peralatan MPASI", "Kantong ASI"],
  },
  "Tools & Hardware": {
    "Measuring Tools": ["Meteran", "Waterpass Laser", "Multimeter", "Jangka Sorong"],
    "Power Tools": ["Bor", "Gerinda", "Obeng Listrik", "Gergaji Mesin", "Jet Cleaner"],
    "Garden Tools": ["Gunting Tanaman", "Sprayer", "Selang", "Mesin Potong Rumput"],
    "Hardware": ["Sekrup & Paku", "Engsel", "Kunci & Gembok", "Lem & Perekat"],
    "Soldering Equipment": ["Solder", "Timah", "Heat Gun"],
    "Hand Tools": ["Obeng Set", "Kunci Pas", "Tang", "Palu", "Cutter"],
    "Pumps & Plumbing": ["Pompa Air", "Kran", "Pipa & Sambungan"],
    "Tool Organizers": ["Kotak Perkakas", "Tas Perkakas", "Rak Alat"],
  },
  "Textiles & Soft Furnishings": {
    "Bedding and Linens": ["Sprei", "Bedcover", "Selimut", "Bantal & Guling", "Kasur Lipat"],
    "Household Textiles": ["Gorden", "Karpet", "Taplak Meja", "Handuk", "Sarung Sofa"],
    "Fabrics & Sewing Supplies": ["Benang", "Jarum & Alat Jahit", "Kain Meteran", "Mesin Jahit Mini"],
  },
  "Pet Supplies": {
    "Dog & Cat Grooming": ["Shampoo Hewan", "Sisir", "Gunting Kuku"],
    "Dog & Cat Litter": ["Pasir Kucing", "Litter Box", "Pee Pad"],
    "Dog & Cat Accessories": ["Kalung & Tali", "Mainan Hewan", "Tas Hewan"],
    "Fish & Aquatic Supplies": ["Akuarium", "Pompa & Filter", "Pakan Ikan", "Lampu Akuarium"],
    "Dog & Cat Healthcare": ["Vitamin Hewan", "Obat Kutu", "Obat Cacing"],
    "Small Animal Supplies": ["Pakan Hamster", "Kandang Kecil", "Pakan Kelinci"],
    "Dog & Cat Clothing": ["Baju Hewan", "Bandana", "Sepatu Hewan"],
    "Dog & Cat Food": ["Makanan Kering", "Makanan Basah", "Snack Hewan", "Susu Hewan"],
    "Farm Animal & Poultry Supplies": ["Pakan Ternak", "Vitamin Unggas", "Peralatan Kandang"],
    "Dog & Cat Furniture": ["Cat Tree", "Tempat Tidur Hewan", "Kandang"],
    "Bird Supplies": ["Pakan Burung", "Sangkar", "Vitamin Burung"],
    "Reptile & Amphibian Supplies": ["Terrarium", "Lampu Pemanas", "Pakan Reptil"],
  },
  "Home Improvement": {
    "Bathroom Fixtures": ["Shower", "Wastafel", "Kloset", "Water Heater Fitting"],
    "Garden Supplies": ["Pot", "Bibit Tanaman", "Pupuk", "Media Tanam"],
    "Lights & Lighting": ["Lampu LED", "Lampu Tidur", "Lampu Sorot", "LED Strip"],
    "Building Supplies": ["Cat", "Wallpaper", "Pelapis Anti Bocor", "Lantai Vinyl"],
    "Kitchen Fixtures": ["Kran Dapur", "Sink", "Rak Tanam"],
    "Electrical Equipment & Supplies": ["Stop Kontak", "Saklar", "Kabel Listrik", "MCB"],
    "Security & Safety": ["CCTV", "Alarm", "Kunci Pintu", "APAR"],
    "Smart Home Systems": ["Smart Plug", "Smart Lamp", "Smart Door Lock", "Sensor Rumah"],
    "Solar & Wind Power": ["Lampu Tenaga Surya", "Panel Surya", "Baterai Surya"],
  },
  "Food & Beverages": {
    "Pantry Food": ["Mie Instan", "Makanan Kaleng", "Sambal & Lauk Kemasan", "Makanan Beku Kering"],
    "Drinks": ["Kopi", "Teh", "Minuman Serbuk", "Jus & Sirup"],
    "Snacks": ["Keripik", "Cokelat & Permen", "Biskuit", "Snack Pedas", "Kacang"],
    "Staples & Cooking Essentials": ["Beras", "Minyak Goreng", "Bumbu Instan", "Gula & Garam", "Saus & Kecap"],
    "Baking": ["Tepung", "Bahan Kue", "Topping", "Pewarna Makanan"],
    "Milk & Dairy": ["Susu Bubuk", "Susu UHT", "Keju", "Yogurt"],
    "Fresh & Frozen Food": ["Frozen Food", "Daging & Seafood", "Buah Segar", "Sayur Segar"],
    "Beer, Wine & Spirits": ["Bir", "Wine", "Spirits"],
  },
  "Muslim Fashion": {
    "Hijabs": ["Pashmina", "Hijab Segi Empat", "Bergo Instan", "Ciput & Inner", "Khimar"],
    "Women's Islamic Clothing": ["Gamis", "Abaya", "Tunik", "Set Muslimah"],
    "Men's Islamic Clothing": ["Baju Koko", "Gamis Pria", "Sarung", "Celana Sirwal"],
    "Islamic Accessories": ["Peci", "Bros Hijab", "Manset", "Tasbih"],
    "Prayer Attire & Equipment": ["Mukena", "Sajadah", "Al-Quran & Rehal"],
    "Islamic Sportswear": ["Baju Renang Muslimah", "Hijab Sport", "Set Olahraga Muslimah"],
    "Outerwear": ["Cardigan Panjang", "Vest", "Outer Muslimah"],
    "Kids' Islamic Clothing": ["Gamis Anak", "Koko Anak", "Mukena Anak", "Hijab Anak"],
    "Umroh Equipment": ["Kain Ihram", "Koper Umroh", "Perlengkapan Umroh"],
  },
  "Books, Magazines & Audio": {
    "Humanities & Social Sciences": ["Sejarah", "Psikologi", "Hukum & Politik"],
    "Lifestyle & Hobbies": ["Resep & Masak", "Pengembangan Diri", "Kesehatan"],
    "Literature & Art": ["Novel", "Komik", "Seni & Desain"],
    "Education & Schooling": ["Buku Pelajaran", "Latihan Soal", "Kamus"],
    "Children's & Infants' Books": ["Buku Cerita", "Buku Aktivitas", "Busy Book"],
    "Economics & Management": ["Bisnis", "Keuangan", "Pemasaran"],
    "Science & Technology": ["Sains", "Komputer", "Teknik"],
    "Magazines & Newspapers": ["Majalah", "Koran", "Katalog"],
    "Video & Music": ["CD & Vinyl", "DVD", "Audiobook"],
  },
  "Household Appliances": {
    "Home Appliances": ["Kipas Angin", "Vacuum Cleaner", "Setrika", "Air Purifier & Humidifier"],
    "Kitchen Appliances": ["Blender", "Air Fryer", "Rice Cooker", "Mixer", "Dispenser"],
    "Large Home Appliances": ["Kulkas", "Mesin Cuci", "AC", "TV", "Freezer"],
    "Commercial Appliances": ["Mesin Es", "Mesin Kopi Komersial", "Showcase", "Mesin Sealer"],
  },
  "Health": {
    "Nutrition & Wellness": ["Vitamin", "Suplemen Diet", "Kolagen", "Herbal", "Madu"],
    "Alternative Medications & Treatments": ["Minyak Gosok", "Koyo", "Terapi Tradisional"],
    "Medical Supplies": ["Tensimeter", "Alat Cek Gula Darah", "Masker Medis", "P3K"],
  },
  "Furniture": {
    "Commercial Furniture": ["Meja Kantor", "Kursi Kantor", "Etalase"],
    "Outdoor Furniture": ["Kursi Taman", "Meja Lipat Outdoor", "Ayunan"],
    "Indoor Furniture": ["Rak Buku", "Lemari", "Meja Belajar"],
    "Children's Furniture": ["Meja Belajar Anak", "Kursi Anak", "Lemari Anak"],
    "Home Furniture": ["Sofa", "Tempat Tidur", "Meja Makan", "Kabinet TV"],
  },
  "Jewelry Accessories & Derivatives": {
    "Natural Crystal": ["Gelang Kristal", "Kalung Kristal", "Batu Kristal"],
    "Artificial Gemstones": ["Zircon", "Moissanite", "Permata Sintetis"],
    "Platinum, Carat Gold": ["Cincin", "Kalung", "Anting"],
    "Silver": ["Cincin Perak", "Gelang Perak", "Kalung Perak"],
    "Non-natural Crystal": ["Kristal Kaca", "Kristal Buatan"],
    "Jade": ["Gelang Giok", "Liontin Giok"],
    "Semiprecious Stones": ["Batu Akik", "Gelang Batu"],
    "Pearl": ["Kalung Mutiara", "Anting Mutiara"],
    "Mellite": ["Liontin Mellite", "Gelang Mellite"],
    "Amber": ["Liontin Amber", "Gelang Amber"],
    "Gold": ["Cincin Emas", "Gelang Emas", "Kalung Emas"],
    "Diamond": ["Cincin Berlian", "Anting Berlian", "Liontin Berlian"],
    "Ruby, Sapphire & Emerald": ["Ruby", "Safir", "Zamrud"],
  },
  "Collectibles": {
    "Trading Cards & Accessories": ["Kartu Koleksi", "Sleeve & Binder"],
    "Sports Collectibles": ["Merchandise Bertanda Tangan", "Kartu Olahraga"],
    "Entertainment": ["Merchandise K-Pop", "Action Figure Anime", "Blind Box"],
    "Cultural Items": ["Kerajinan Daerah", "Wayang & Topeng", "Benda Seni"],
  },
  "Pre-Owned": {
    "Footwear": ["Sneakers Bekas", "Sepatu Formal Bekas"],
    "Pre-Loved Luggage & Bags": ["Tas Branded Preloved", "Koper Preloved"],
    "Fashion Accessories": ["Jam Preloved", "Kacamata Preloved"],
    "Luggage & Travel": ["Koper Bekas", "Tas Travel Bekas"],
    "Collectible Trading Cards": ["Kartu Single", "Booster Lama"],
    "Refurbished Phones & Electronics": ["HP Bekas", "Tablet Bekas", "Laptop Bekas"],
  },
  "Bookings & Vouchers": {},
  "Virtual Products": {},
};

// Formatting utilities (Indonesian locale)
export function formatRupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

export function formatCompact(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.', ',')} jt`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace('.', ',')} rb`;
  return value.toLocaleString('id-ID');
}

export function formatDateShort(iso: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const m = parseInt(parts[1], 10) - 1;
  return `${parseInt(parts[2], 10)} ${months[m] || parts[1]} ${parts[0]}`;
}

export function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
