import re
import uuid

# Configuration
input_file = r'e:\one more bite\shared\food_items_rows.sql'
output_file = r'e:\one more bite\shared\converted_menu_items.sql'
outlet_id = '00000000-0000-0000-0000-000000000000'

with open(input_file, 'r', encoding='utf-8') as f:
    content = f.read()

# Change table name
content = content.replace('"food_items"', '"menu_items"')

# Change columns
# Original: ("id", "category", "name", "price", "is_available", "image_url", "created_at")
# New: ("id", "outlet_id", "category", "name", "price", "is_available", "image_url")
content = content.replace('("id", "category", "name", "price", "is_available", "image_url", "created_at")', 
                          '("id", "outlet_id", "category", "name", "price", "is_available", "image_url")')

# Extract all value tuples
pattern = r"\('(\d+)', '([^']+)', '([^']+)', '(\d+)', '([^']+)', (null|'[^']+'), '([^']+)'\)"

def replace_values(match):
    original_id = match.group(1)
    category = match.group(2)
    name = match.group(3)
    price = match.group(4)
    is_available = match.group(5) # 'true' or 'false'
    image_url = match.group(6)
    
    # Generate a deterministic UUID based on the original ID to keep it somewhat stable if run twice
    new_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"food_item_{original_id}"))
    
    # Return new tuple
    # Note: price and is_available should be unquoted in the final SQL if they are integer/boolean
    return f"('{new_id}', '{outlet_id}', '{category}', '{name}', {price}, {is_available}, {image_url})"

new_content = re.sub(pattern, replace_values, content)

with open(output_file, 'w', encoding='utf-8') as f:
    f.write(new_content)

print(f"Successfully converted SQL to {output_file}")
