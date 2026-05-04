import os
from PIL import Image, ImageDraw

def create_icon(size):
    # Create a simple colored block with a letter
    img = Image.new('RGB', (size, size), color='#8b5cf6')
    d = ImageDraw.Draw(img)
    # Just draw a simple white rectangle/text as a "logo"
    # We won't fuss with fonts, just a center square
    rect_size = size // 2
    offset = (size - rect_size) // 2
    d.rectangle([offset, offset, offset + rect_size, offset + rect_size], fill='white')
    
    # Save
    img.save(f'../extension/icons/icon{size}.png')
    print(f'Created icon{size}.png')

if __name__ == "__main__":
    try:
        if not os.path.exists('../extension/icons'):
            os.makedirs('../extension/icons')
        
        for size in [16, 48, 128]:
            create_icon(size)
    except ImportError:
        print("Pillow not found. Please install it with 'pip install pillow'")
