from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM
import uvicorn
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Dyslexia Reader Backend")

# Enable CORS for the extension
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify the extension ID
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load model and tokenizer
MODEL_NAME = "t5-small"
try:
    print(f"Loading model: {MODEL_NAME}...")
    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
    model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_NAME)
    print("Model loaded successfully.")
except Exception as e:
    print(f"Error loading model: {e}")
    # We will handle the error gracefully if model fails to load, maybe fall back to a dummy or error out
    tokenizer = None
    model = None

from typing import List, Union

class SimplifyRequest(BaseModel):
    text: Union[str, List[str]]

@app.post("/simplify")
async def simplify_text(request: SimplifyRequest):
    if not model or not tokenizer:
        raise HTTPException(status_code=500, detail="Model not initialized")
    
    input_text = request.text
    if not input_text:
        return {"simplified": ""}

    # Prefix for T5 summarization/simplification
    # T5 was trained on multiple tasks. 'summarize:' is often used, or we can try a specific prompt.
    # For simplification specifically, often 'simplify:' or 'paraphrase:' might work if fine-tuned, 
    # but base T5-small works decent with 'summarize:'.
    # However, the user wants simplification. Let's try "simplify: " logic if available or just implicit summarization which simplifies.
    # Let's use "summarize: " as a proxy for simplification for t5-small if we don't have a specific fine-tune.
    # Actually, let's use a specific task prefix if possible. "simplify English to English" isn't standard T5.
    # We will use "summarize: " as it generally shortens and simplifies.
    
    # Batch processing for efficiency
    preprocess_text = ["summarize: " + t for t in request.text] if isinstance(request.text, list) else ["summarize: " + request.text]
    
    try:
        # Tokenize batch
        inputs = tokenizer(preprocess_text, return_tensors="pt", max_length=512, truncation=True, padding=True)
        
        # Generate summaries
        summary_ids = model.generate(
            inputs["input_ids"], 
            max_length=150, 
            min_length=10, 
            length_penalty=2.0, 
            num_beams=4, 
            early_stopping=True
        )
        
        # Decode
        outputs = [tokenizer.decode(g, skip_special_tokens=True) for g in summary_ids]
        
        # Return list if input was list, else single string
        if isinstance(request.text, list):
             return {"simplified": outputs}
        else:
             return {"simplified": outputs[0]}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
def health_check():
    return {"status": "ok"}

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
