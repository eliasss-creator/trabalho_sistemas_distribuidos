from fastapi import FastAPI, File, UploadFile
from ultralytics import YOLO
from PIL import Image
import pytesseract
import io

app = FastAPI(title="Vision Service - Estufa")
model = YOLO("yolov8n.pt")

# Classes COCO definidas no planejamento: copo, vaso e vaso com planta
TARGET_CLASSES = {"cup", "vase", "potted plant"}

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/analyze")
async def analyze_image(file: UploadFile = File(...)):
    contents = await file.read()
    image = Image.open(io.BytesIO(contents)).convert("RGB")
    width, height = image.size

    # 1. Detecção de objetos com YOLOv8 (somente cup, vase, potted plant)
    results = model.predict(image, conf=0.25, verbose=False)
    detections = []
    ocr_snippets = []

    for r in results:
        for box in r.boxes:
            cls_id = int(box.cls[0])
            cls_name = model.names[cls_id]
            if cls_name not in TARGET_CLASSES:
                continue

            x1, y1, x2, y2 = [float(x) for x in box.xyxy[0].tolist()]
            # 2. Só executa Tesseract (lang="por") quando encontra um dos objetos
            crop = image.crop((max(0, int(x1)), max(0, int(y1)), min(width, int(x2)), min(height, int(y2))))
            texto_objeto = pytesseract.image_to_string(crop, lang="por").strip()
            if texto_objeto:
                ocr_snippets.append(texto_objeto)

            detections.append({
                "classe": cls_name,
                "confianca": round(float(box.conf[0]), 4),
                "bbox": [round(x1, 2), round(y1, 2), round(x2, 2), round(y2, 2)],
                "texto_lido": texto_objeto
            })

    ocr_text = " | ".join(ocr_snippets)

    return {
        "deteccoes": detections,
        "total_objetos": len(detections),
        "ocr_texto": ocr_text
    }
