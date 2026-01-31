-- Add is_available column to order_items table
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT true;
