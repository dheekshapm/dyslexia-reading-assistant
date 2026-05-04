# Dyslexia-Friendly Reading Assistant

This project contains a Chrome Extension and a Python Backend to assist users with dyslexia.

## Structure
- `backend/`: FastAPI server with T5 text simplification model.
- `extension/`: Chrome Extension (Manifest V3).

## Setup & Running

### 1. Backend
The backend requires Python.
```bash
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
python main.py
```
The server will start at `http://localhost:8000`.

### 2. Extension
1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked**.
4. Select the `dyslexia_reader/extension` folder.

## Usage
1. Click the extension icon in the toolbar.
2. Toggle "Reading Ruler" or adjust fonts/colors.
3. Click "Simplify Text" to simplify the main content of the current page.

## Demo
Open `demo_page.html` in your browser to test the content extraction and simplification (ensure backend is running).
