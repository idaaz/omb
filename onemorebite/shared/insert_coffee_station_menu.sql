-- Insert menu items for Coffee Station
-- Outlet ID: 11111111-1111-1111-1111-111111111111

DELETE FROM menu_items WHERE outlet_id = '11111111-1111-1111-1111-111111111111';

INSERT INTO menu_items (id, outlet_id, name, description, price, category, is_available) VALUES
-- Bakery
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Veg Patty', 'Freshly baked veg patty', 80, 'Bakery', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chicken Patty', 'Freshly baked chicken patty', 90, 'Bakery', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chocolate Danish', 'Sweet chocolate danish', 100, 'Bakery', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chocolate Donut', 'Glazed chocolate donut', 55, 'Bakery', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Cream Donut', 'Soft cream filled donut', 55, 'Bakery', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chocolate Muffin', 'Rich chocolate muffin', 65, 'Bakery', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Vanilla Muffin', 'Classic vanilla muffin', 65, 'Bakery', true),

-- Light Bites
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Veg Sandwich', 'Healthy veg sandwich', 55, 'Light Bites', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Veg Roll', 'Delicious veg roll', 120, 'Light Bites', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Veg Burger', 'Crispy veg burger', 200, 'Light Bites', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chicken Sandwich', 'Tasty chicken sandwich', 100, 'Light Bites', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chicken Roll', 'Spicy chicken roll', 150, 'Light Bites', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chicken Burger', 'Juicy chicken burger', 250, 'Light Bites', true),

-- Hot Beverages
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Black Tea (Rakura)', 'Premium Rakura black tea', 40, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Hot Chocolate', 'Rich hot chocolate', 150, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Cafe Latte', 'Smooth cafe latte', 150, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Caramel Latte', 'Sweet caramel latte', 180, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Cafe Mocha', 'Chocolatey cafe mocha', 210, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Mocha Madness', 'The ultimate mocha', 280, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Espresso (Single Shot)', 'Pure espresso shot', 105, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Espresso (Double Shot)', 'Double espresso shot', 170, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Americano (Single Shot)', 'Classic americano', 110, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Americano (Double Shot)', 'Strong americano', 170, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Cappuccino (Single Shot)', 'Frothy cappuccino', 150, 'Hot Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Cappuccino (Double Shot)', 'Double shot cappuccino', 220, 'Hot Beverages', true),

-- Iced Beverages
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Cold Chocolate', 'Refreshing cold chocolate', 160, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Lemon Iced Tea', 'Tangy lemon iced tea', 90, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Peach Iced Tea', 'Sweet peach iced tea', 180, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Lemonade', 'Classic lemonade', 150, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Lemon Refresher', 'Fizzy lemon refresher', 120, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Watermelon Juice', 'Fresh watermelon juice', 100, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Virgin Mojito', 'Minty virgin mojito', 175, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Iced Americano', 'Chilled americano', 120, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Iced Cappuccino', 'Chilled cappuccino', 160, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Iced Latte', 'Chilled latte', 160, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Iced Caramel Latte', 'Chilled caramel latte', 190, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Iced Mocha', 'Chilled mocha', 220, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Iced Mocha Madness', 'Ultimate chilled mocha', 290, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Mocha Frappe', 'Blended mocha frappe', 220, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Caramel Frappe', 'Blended caramel frappe', 220, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Crazy Cookies Frappe', 'Cookie crumble frappe', 240, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Oreo Shake', 'Classic oreo shake', 240, 'Iced Beverages', true),
(gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Chocolate Milkshake', 'Creamy chocolate milkshake', 150, 'Iced Beverages', true);
