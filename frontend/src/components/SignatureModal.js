import { useState, useRef, useEffect } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Pen, Type, Upload, Check, Trash2, X } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const CURSIVE_FONTS = [
  { name: "Brush Script", css: "'Brush Script MT', cursive" },
  { name: "Lucida", css: "'Lucida Handwriting', cursive" },
  { name: "Segoe Script", css: "'Segoe Script', cursive" },
  { name: "Comic Sans", css: "'Comic Sans MS', cursive" },
];

export default function SignatureModal({ open, onClose, onPlace }) {
  const [tab, setTab] = useState("draw");
  const [typedName, setTypedName] = useState("");
  const [selectedFont, setSelectedFont] = useState(0);
  const [savedSignatures, setSavedSignatures] = useState([]);
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (open) {
      loadSavedSignatures();
    }
  }, [open]);

  useEffect(() => {
    if (open && tab === "draw") {
      setTimeout(initCanvas, 100);
    }
  }, [open, tab]);

  const loadSavedSignatures = async () => {
    try {
      const { data } = await axios.get(`${API}/signatures`, { withCredentials: true });
      setSavedSignatures(data);
    } catch { /* ignore */ }
  };

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#0A0A0A";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const startDraw = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    isDrawingRef.current = true;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY) - rect.top;
    lastPosRef.current = { x, y };
  };

  const draw = (e) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY) - rect.top;
    ctx.beginPath();
    ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    lastPosRef.current = { x, y };
  };

  const endDraw = () => {
    isDrawingRef.current = false;
  };

  const getDrawnSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return canvas.toDataURL("image/png");
  };

  const getTypedSignature = () => {
    if (!typedName.trim()) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 120;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 400, 120);
    ctx.fillStyle = "#0A0A0A";
    ctx.font = `36px ${CURSIVE_FONTS[selectedFont].css}`;
    ctx.textBaseline = "middle";
    ctx.fillText(typedName, 20, 60);
    return canvas.toDataURL("image/png");
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxW = 400;
        const maxH = 120;
        const scale = Math.min(maxW / img.width, maxH / img.height);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/png");
        onPlace(dataUrl);
        saveSignatureToServer(dataUrl, "upload");
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };

  const saveSignatureToServer = async (data, type) => {
    try {
      await axios.post(`${API}/signatures`, {
        data,
        type,
        name: `Signature (${type})`,
      }, { withCredentials: true });
    } catch { /* ignore save failure */ }
  };

  const handlePlaceDrawn = () => {
    const data = getDrawnSignature();
    if (data) {
      onPlace(data);
      saveSignatureToServer(data, "draw");
    }
  };

  const handlePlaceTyped = () => {
    const data = getTypedSignature();
    if (data) {
      onPlace(data);
      saveSignatureToServer(data, "type");
    }
  };

  const handleUseSaved = (sig) => {
    onPlace(sig.data);
  };

  const handleDeleteSaved = async (sigId) => {
    try {
      await axios.delete(`${API}/signatures/${sigId}`, { withCredentials: true });
      setSavedSignatures(prev => prev.filter(s => s.id !== sigId));
      toast.success("Signature deleted");
    } catch {
      toast.error("Delete failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-lg" data-testid="signature-modal">
        <DialogHeader>
          <DialogTitle style={{ fontFamily: "var(--font-heading)" }}>Add Signature</DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid w-full grid-cols-4 h-10">
            <TabsTrigger value="draw" className="text-xs" data-testid="sig-tab-draw">
              <Pen className="w-3.5 h-3.5 mr-1.5" /> Draw
            </TabsTrigger>
            <TabsTrigger value="type" className="text-xs" data-testid="sig-tab-type">
              <Type className="w-3.5 h-3.5 mr-1.5" /> Type
            </TabsTrigger>
            <TabsTrigger value="upload" className="text-xs" data-testid="sig-tab-upload">
              <Upload className="w-3.5 h-3.5 mr-1.5" /> Upload
            </TabsTrigger>
            <TabsTrigger value="saved" className="text-xs" data-testid="sig-tab-saved">
              <Check className="w-3.5 h-3.5 mr-1.5" /> Saved
            </TabsTrigger>
          </TabsList>

          <TabsContent value="draw" className="mt-4">
            <div className="space-y-3">
              <canvas
                ref={canvasRef}
                width={440}
                height={160}
                className="signature-canvas w-full bg-white"
                onMouseDown={startDraw}
                onMouseMove={draw}
                onMouseUp={endDraw}
                onMouseLeave={endDraw}
                onTouchStart={startDraw}
                onTouchMove={draw}
                onTouchEnd={endDraw}
                data-testid="signature-draw-canvas"
              />
              <p className="text-xs text-[var(--ink-muted)] text-center">Draw your signature above</p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={clearCanvas} className="flex-1" data-testid="sig-clear-btn">
                  Clear
                </Button>
                <Button onClick={handlePlaceDrawn} className="flex-1 bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white" data-testid="sig-place-drawn-btn">
                  Place Signature
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="type" className="mt-4">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-sm">Your Name</Label>
                <Input
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder="Type your name"
                  data-testid="sig-typed-name-input"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm">Font Style</Label>
                <div className="grid grid-cols-2 gap-2">
                  {CURSIVE_FONTS.map((font, i) => (
                    <button
                      key={i}
                      className={`p-3 rounded-lg border-2 text-left transition-colors ${
                        selectedFont === i ? 'border-[var(--blue-primary)] bg-[var(--blue-light)]' : 'border-[var(--border-light)] hover:border-[var(--border-medium)]'
                      }`}
                      onClick={() => setSelectedFont(i)}
                      data-testid={`sig-font-${i}`}
                    >
                      <span style={{ fontFamily: font.css, fontSize: 20 }}>{typedName || "Your Name"}</span>
                    </button>
                  ))}
                </div>
              </div>
              <Button
                onClick={handlePlaceTyped}
                disabled={!typedName.trim()}
                className="w-full bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white"
                data-testid="sig-place-typed-btn"
              >
                Place Signature
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="upload" className="mt-4">
            <div className="space-y-4">
              <div className="border-2 border-dashed border-[var(--border-medium)] rounded-xl p-8 text-center">
                <Upload className="w-8 h-8 mx-auto mb-3 text-[var(--ink-muted)]" />
                <p className="text-sm text-[var(--ink-muted)] mb-3">Upload a signature image</p>
                <label>
                  <Button variant="outline" className="cursor-pointer" asChild>
                    <span>Choose File</span>
                  </Button>
                  <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} data-testid="sig-upload-input" />
                </label>
              </div>
              <p className="text-xs text-[var(--ink-muted)]">Supports PNG, JPG, and other image formats</p>
            </div>
          </TabsContent>

          <TabsContent value="saved" className="mt-4">
            {savedSignatures.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-[var(--ink-muted)]">No saved signatures yet</p>
                <p className="text-xs text-[var(--ink-muted)] mt-1">Create a signature to save it for later use</p>
              </div>
            ) : (
              <ScrollArea className="h-64">
                <div className="space-y-2">
                  {savedSignatures.map(sig => (
                    <div key={sig.id} className="flex items-center gap-3 p-3 rounded-lg border border-[var(--border-light)] hover:bg-gray-50 group" data-testid={`saved-sig-${sig.id}`}>
                      <img src={sig.data} alt={sig.name} className="h-10 flex-1 object-contain" />
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" onClick={() => handleUseSaved(sig)} data-testid={`use-saved-sig-${sig.id}`}>
                          Use
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteSaved(sig.id)} className="text-[var(--red-signal)]" data-testid={`delete-saved-sig-${sig.id}`}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
