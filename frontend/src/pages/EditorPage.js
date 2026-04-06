import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import * as pdfjsLib from "pdfjs-dist";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import SignatureModal from "@/components/SignatureModal";
import {
  ArrowLeft,
  Download,
  Save,
  Type,
  Highlighter,
  Pen,
  PenTool,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  FileText,
  X,
  MousePointer,
  Minus,
} from "lucide-react";

// PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js`;

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const TOOLS = {
  SELECT: "select",
  TEXT: "text",
  HIGHLIGHT: "highlight",
  DRAW: "draw",
  SIGNATURE: "signature",
};

export default function EditorPage() {
  const { docId } = useParams();
  const navigate = useNavigate();
  const [doc, setDoc] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pageImages, setPageImages] = useState([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [activeTool, setActiveTool] = useState(TOOLS.SELECT);
  const [annotations, setAnnotations] = useState([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentPath, setCurrentPath] = useState([]);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [textInput, setTextInput] = useState({ active: false, x: 0, y: 0, text: "" });
  const [selectedAnnotation, setSelectedAnnotation] = useState(null);
  const [highlightStart, setHighlightStart] = useState(null);
  const [drawColor, setDrawColor] = useState("#0A0A0A");
  const [textColor, setTextColor] = useState("#0A0A0A");
  const [textSize, setTextSize] = useState(16);
  const canvasRef = useRef(null);
  const overlayRef = useRef(null);
  const containerRef = useRef(null);

  // Load document
  useEffect(() => {
    const loadDoc = async () => {
      try {
        const { data: docData } = await axios.get(`${API}/documents/${docId}`, { withCredentials: true });
        setDoc(docData);
        const response = await axios.get(`${API}/documents/${docId}/download`, {
          withCredentials: true,
          responseType: "arraybuffer"
        });
        setPdfBytes(new Uint8Array(response.data));
      } catch (err) {
        toast.error("Failed to load document");
        navigate("/dashboard");
      }
    };
    loadDoc();
  }, [docId, navigate]);

  // Render PDF pages
  useEffect(() => {
    if (!pdfBytes) return;
    const renderPages = async () => {
      try {
        const pdf = await pdfjsLib.getDocument({ data: pdfBytes }).promise;
        setTotalPages(pdf.numPages);
        const images = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext("2d");
          await page.render({ canvasContext: ctx, viewport }).promise;
          images.push({
            dataUrl: canvas.toDataURL("image/png"),
            width: viewport.width,
            height: viewport.height,
            naturalWidth: viewport.width,
            naturalHeight: viewport.height,
          });
        }
        setPageImages(images);
      } catch (err) {
        toast.error("Failed to render PDF");
      }
    };
    renderPages();
  }, [pdfBytes]);

  // Draw annotations on overlay canvas
  const drawOverlay = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas || !pageImages[currentPage]) return;
    const img = pageImages[currentPage];
    canvas.width = img.width * zoom;
    canvas.height = img.height * zoom;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(zoom, zoom);

    // Draw annotations for this page
    const pageAnnotations = annotations.filter(a => a.page === currentPage);
    for (const ann of pageAnnotations) {
      if (ann.type === "highlight") {
        ctx.fillStyle = "rgba(255, 235, 59, 0.35)";
        ctx.fillRect(ann.x, ann.y, ann.width, ann.height);
      } else if (ann.type === "text") {
        ctx.font = `${ann.fontSize || 16}px 'DM Sans', sans-serif`;
        ctx.fillStyle = ann.color || "#0A0A0A";
        ctx.fillText(ann.text, ann.x, ann.y);
      } else if (ann.type === "draw") {
        ctx.strokeStyle = ann.color || "#0A0A0A";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (ann.points && ann.points.length > 1) {
          ctx.beginPath();
          ctx.moveTo(ann.points[0].x, ann.points[0].y);
          for (let i = 1; i < ann.points.length; i++) {
            ctx.lineTo(ann.points[i].x, ann.points[i].y);
          }
          ctx.stroke();
        }
      } else if (ann.type === "signature") {
        const img2 = new Image();
        img2.onload = () => {
          ctx.drawImage(img2, ann.x, ann.y, ann.width || 200, ann.height || 80);
        };
        img2.src = ann.data;
      }
    }

    // Draw current path
    if (currentPath.length > 1) {
      ctx.strokeStyle = drawColor;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(currentPath[0].x, currentPath[0].y);
      for (let i = 1; i < currentPath.length; i++) {
        ctx.lineTo(currentPath[i].x, currentPath[i].y);
      }
      ctx.stroke();
    }

    // Draw current highlight
    if (highlightStart && activeTool === TOOLS.HIGHLIGHT) {
      ctx.fillStyle = "rgba(255, 235, 59, 0.35)";
      // will be drawn on mouseup
    }
  }, [annotations, currentPage, pageImages, zoom, currentPath, highlightStart, activeTool, drawColor]);

  useEffect(() => { drawOverlay(); }, [drawOverlay]);

  // Redraw signatures after image loads
  useEffect(() => {
    const timer = setTimeout(drawOverlay, 100);
    return () => clearTimeout(timer);
  }, [annotations, drawOverlay]);

  const getCanvasCoords = (e) => {
    const canvas = overlayRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / zoom,
      y: (e.clientY - rect.top) / zoom,
    };
  };

  const handleCanvasMouseDown = (e) => {
    const coords = getCanvasCoords(e);
    if (activeTool === TOOLS.DRAW) {
      setIsDrawing(true);
      setCurrentPath([coords]);
    } else if (activeTool === TOOLS.HIGHLIGHT) {
      setHighlightStart(coords);
      setIsDrawing(true);
    } else if (activeTool === TOOLS.TEXT) {
      setTextInput({ active: true, x: coords.x, y: coords.y, text: "" });
    } else if (activeTool === TOOLS.SIGNATURE) {
      setShowSignatureModal(true);
      // Store target position
      setTextInput({ active: false, x: coords.x, y: coords.y, text: "" });
    }
  };

  const handleCanvasMouseMove = (e) => {
    if (!isDrawing) return;
    const coords = getCanvasCoords(e);
    if (activeTool === TOOLS.DRAW) {
      setCurrentPath(prev => [...prev, coords]);
    }
  };

  const handleCanvasMouseUp = (e) => {
    if (!isDrawing) return;
    const coords = getCanvasCoords(e);
    if (activeTool === TOOLS.DRAW && currentPath.length > 1) {
      setAnnotations(prev => [...prev, {
        id: Date.now().toString(),
        type: "draw",
        page: currentPage,
        points: [...currentPath, coords],
        color: drawColor,
      }]);
      setCurrentPath([]);
    } else if (activeTool === TOOLS.HIGHLIGHT && highlightStart) {
      const x = Math.min(highlightStart.x, coords.x);
      const y = Math.min(highlightStart.y, coords.y);
      const w = Math.abs(coords.x - highlightStart.x);
      const h = Math.abs(coords.y - highlightStart.y);
      if (w > 5 && h > 5) {
        setAnnotations(prev => [...prev, {
          id: Date.now().toString(),
          type: "highlight",
          page: currentPage,
          x, y, width: w, height: h,
        }]);
      }
      setHighlightStart(null);
    }
    setIsDrawing(false);
  };

  const handleTextSubmit = () => {
    if (!textInput.text.trim()) {
      setTextInput({ active: false, x: 0, y: 0, text: "" });
      return;
    }
    setAnnotations(prev => [...prev, {
      id: Date.now().toString(),
      type: "text",
      page: currentPage,
      x: textInput.x,
      y: textInput.y,
      text: textInput.text,
      color: textColor,
      fontSize: textSize,
    }]);
    setTextInput({ active: false, x: 0, y: 0, text: "" });
  };

  const handleSignaturePlace = (sigData) => {
    setAnnotations(prev => [...prev, {
      id: Date.now().toString(),
      type: "signature",
      page: currentPage,
      x: textInput.x || 100,
      y: textInput.y || 400,
      width: 200,
      height: 80,
      data: sigData,
    }]);
    setShowSignatureModal(false);
  };

  const removeAnnotation = (id) => {
    setAnnotations(prev => prev.filter(a => a.id !== id));
    setSelectedAnnotation(null);
  };

  const undoLast = () => {
    setAnnotations(prev => {
      const pageAnns = prev.filter(a => a.page === currentPage);
      if (pageAnns.length === 0) return prev;
      const lastId = pageAnns[pageAnns.length - 1].id;
      return prev.filter(a => a.id !== lastId);
    });
  };

  // Download with annotations baked in
  const handleDownload = async () => {
    if (!pdfBytes) return;
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const pages = pdfDoc.getPages();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

      for (const ann of annotations) {
        if (ann.page >= pages.length) continue;
        const page = pages[ann.page];
        const { width: pw, height: ph } = page.getSize();
        const img = pageImages[ann.page];
        if (!img) continue;
        const scaleX = pw / img.naturalWidth;
        const scaleY = ph / img.naturalHeight;

        if (ann.type === "text") {
          const fontSize = (ann.fontSize || 16) * scaleX;
          const c = hexToRgb(ann.color || "#0A0A0A");
          page.drawText(ann.text, {
            x: ann.x * scaleX,
            y: ph - ann.y * scaleY,
            size: fontSize,
            font,
            color: rgb(c.r / 255, c.g / 255, c.b / 255),
          });
        } else if (ann.type === "highlight") {
          page.drawRectangle({
            x: ann.x * scaleX,
            y: ph - (ann.y + ann.height) * scaleY,
            width: ann.width * scaleX,
            height: ann.height * scaleY,
            color: rgb(1, 0.92, 0.23),
            opacity: 0.35,
          });
        } else if (ann.type === "draw") {
          if (ann.points && ann.points.length > 1) {
            const c = hexToRgb(ann.color || "#0A0A0A");
            for (let i = 0; i < ann.points.length - 1; i++) {
              const from = ann.points[i];
              const to = ann.points[i + 1];
              page.drawLine({
                start: { x: from.x * scaleX, y: ph - from.y * scaleY },
                end: { x: to.x * scaleX, y: ph - to.y * scaleY },
                thickness: 2 * scaleX,
                color: rgb(c.r / 255, c.g / 255, c.b / 255),
              });
            }
          }
        } else if (ann.type === "signature" && ann.data) {
          try {
            const sigImageBytes = await fetch(ann.data).then(r => r.arrayBuffer());
            const sigImage = await pdfDoc.embedPng(new Uint8Array(sigImageBytes));
            page.drawImage(sigImage, {
              x: ann.x * scaleX,
              y: ph - (ann.y + (ann.height || 80)) * scaleY,
              width: (ann.width || 200) * scaleX,
              height: (ann.height || 80) * scaleY,
            });
          } catch (e) {
            console.warn("Could not embed signature:", e);
          }
        }
      }

      const editedBytes = await pdfDoc.save();
      const blob = new Blob([editedBytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc?.original_filename || "edited.pdf";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("PDF downloaded");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate PDF");
    }
  };

  // Save to cloud
  const handleSave = async () => {
    if (!pdfBytes) return;
    setSaving(true);
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const pages = pdfDoc.getPages();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

      for (const ann of annotations) {
        if (ann.page >= pages.length) continue;
        const page = pages[ann.page];
        const { width: pw, height: ph } = page.getSize();
        const img = pageImages[ann.page];
        if (!img) continue;
        const scaleX = pw / img.naturalWidth;
        const scaleY = ph / img.naturalHeight;

        if (ann.type === "text") {
          const fontSize = (ann.fontSize || 16) * scaleX;
          const c = hexToRgb(ann.color || "#0A0A0A");
          page.drawText(ann.text, {
            x: ann.x * scaleX,
            y: ph - ann.y * scaleY,
            size: fontSize,
            font,
            color: rgb(c.r / 255, c.g / 255, c.b / 255),
          });
        } else if (ann.type === "highlight") {
          page.drawRectangle({
            x: ann.x * scaleX,
            y: ph - (ann.y + ann.height) * scaleY,
            width: ann.width * scaleX,
            height: ann.height * scaleY,
            color: rgb(1, 0.92, 0.23),
            opacity: 0.35,
          });
        } else if (ann.type === "draw") {
          if (ann.points && ann.points.length > 1) {
            const c = hexToRgb(ann.color || "#0A0A0A");
            for (let i = 0; i < ann.points.length - 1; i++) {
              const from = ann.points[i];
              const to = ann.points[i + 1];
              page.drawLine({
                start: { x: from.x * scaleX, y: ph - from.y * scaleY },
                end: { x: to.x * scaleX, y: ph - to.y * scaleY },
                thickness: 2 * scaleX,
                color: rgb(c.r / 255, c.g / 255, c.b / 255),
              });
            }
          }
        } else if (ann.type === "signature" && ann.data) {
          try {
            const sigImageBytes = await fetch(ann.data).then(r => r.arrayBuffer());
            const sigImage = await pdfDoc.embedPng(new Uint8Array(sigImageBytes));
            page.drawImage(sigImage, {
              x: ann.x * scaleX,
              y: ph - (ann.y + (ann.height || 80)) * scaleY,
              width: (ann.width || 200) * scaleX,
              height: (ann.height || 80) * scaleY,
            });
          } catch (e) {
            console.warn("Could not embed signature:", e);
          }
        }
      }

      const editedBytes = await pdfDoc.save();
      const blob = new Blob([editedBytes], { type: "application/pdf" });
      const formData = new FormData();
      formData.append("file", blob, doc?.original_filename || "edited.pdf");
      await axios.post(`${API}/documents/${docId}/save`, formData, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success("Document saved to cloud");
    } catch (err) {
      console.error(err);
      toast.error("Save failed");
    } finally {
      setSaving(false);
    }
  };

  // Remove page
  const handleRemovePage = async (pageIndex) => {
    if (totalPages <= 1) {
      toast.error("Cannot remove the only page");
      return;
    }
    try {
      await axios.post(`${API}/documents/${docId}/remove-pages`, {
        pages: [pageIndex]
      }, { withCredentials: true });
      toast.success("Page removed");
      // Reload document
      const response = await axios.get(`${API}/documents/${docId}/download`, {
        withCredentials: true,
        responseType: "arraybuffer"
      });
      setPdfBytes(new Uint8Array(response.data));
      if (currentPage >= totalPages - 1) setCurrentPage(Math.max(0, totalPages - 2));
      // Remove annotations for that page
      setAnnotations(prev => prev.filter(a => a.page !== pageIndex).map(a => ({
        ...a,
        page: a.page > pageIndex ? a.page - 1 : a.page,
      })));
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to remove page");
    }
  };

  const currentImg = pageImages[currentPage];

  if (!doc || !pdfBytes) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface)]">
        <div className="w-8 h-8 border-2 border-[var(--blue-primary)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-[var(--surface)] flex flex-col" style={{ fontFamily: "var(--font-body)" }}>
        {/* Top Bar */}
        <header className="bg-white border-b border-[var(--border-light)] h-14 flex items-center px-4 gap-3 shrink-0 z-50">
          <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")} data-testid="back-to-dashboard-btn">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <FileText className="w-4 h-4 text-[var(--red-signal)] shrink-0" />
            <span className="text-sm font-medium truncate">{doc.original_filename}</span>
          </div>

          {/* Zoom controls */}
          <div className="flex items-center gap-1 border-x border-[var(--border-light)] px-3 mx-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setZoom(z => Math.max(0.5, z - 0.1))} data-testid="zoom-out-btn">
                  <ZoomOut className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Zoom out</TooltipContent>
            </Tooltip>
            <span className="text-xs text-[var(--ink-muted)] w-12 text-center">{Math.round(zoom * 100)}%</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setZoom(z => Math.min(3, z + 0.1))} data-testid="zoom-in-btn">
                  <ZoomIn className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Zoom in</TooltipContent>
            </Tooltip>
          </div>

          {/* Page nav */}
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCurrentPage(p => Math.max(0, p - 1))} disabled={currentPage === 0} data-testid="prev-page-btn">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-xs text-[var(--ink-muted)] min-w-[60px] text-center">
              {currentPage + 1} / {totalPages}
            </span>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))} disabled={currentPage >= totalPages - 1} data-testid="next-page-btn">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={undoLast} data-testid="undo-btn">
                  <RotateCcw className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Undo last</TooltipContent>
            </Tooltip>
            <Button variant="outline" onClick={handleDownload} className="h-9 px-3 text-sm" data-testid="download-btn">
              <Download className="w-4 h-4 mr-1.5" /> Download
            </Button>
            <Button
              onClick={handleSave}
              disabled={saving}
              className="h-9 px-4 text-sm bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white"
              data-testid="save-btn"
            >
              {saving ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden">
          {/* Left Toolbar */}
          <div className="w-14 bg-white border-r border-[var(--border-light)] flex flex-col items-center py-3 gap-1 shrink-0">
            {[
              { tool: TOOLS.SELECT, icon: MousePointer, label: "Select" },
              { tool: TOOLS.TEXT, icon: Type, label: "Add Text" },
              { tool: TOOLS.HIGHLIGHT, icon: Highlighter, label: "Highlight" },
              { tool: TOOLS.DRAW, icon: Pen, label: "Draw" },
              { tool: TOOLS.SIGNATURE, icon: PenTool, label: "Signature" },
            ].map(({ tool, icon: Icon, label }) => (
              <Tooltip key={tool}>
                <TooltipTrigger asChild>
                  <button
                    className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                      activeTool === tool ? 'tool-btn-active' : 'hover:bg-gray-100 text-[var(--ink)]'
                    }`}
                    onClick={() => setActiveTool(tool)}
                    data-testid={`tool-${tool}-btn`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{label}</TooltipContent>
              </Tooltip>
            ))}

            <div className="w-8 h-px bg-[var(--border-light)] my-2" />

            {/* Color picker for draw/text */}
            {(activeTool === TOOLS.DRAW || activeTool === TOOLS.TEXT) && (
              <div className="flex flex-col items-center gap-1.5">
                {["#0A0A0A", "#1B4DFF", "#E53935", "#2E7D32", "#FF9800"].map(color => (
                  <button
                    key={color}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      (activeTool === TOOLS.DRAW ? drawColor : textColor) === color
                        ? 'border-[var(--ink)] scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                    onClick={() => activeTool === TOOLS.DRAW ? setDrawColor(color) : setTextColor(color)}
                    data-testid={`color-${color}`}
                  />
                ))}
              </div>
            )}

            {activeTool === TOOLS.TEXT && (
              <div className="flex flex-col items-center gap-1 mt-2">
                <span className="text-[10px] text-[var(--ink-muted)]">Size</span>
                {[12, 16, 20, 28].map(s => (
                  <button
                    key={s}
                    className={`w-8 h-6 text-[10px] rounded ${textSize === s ? 'bg-[var(--blue-primary)] text-white' : 'hover:bg-gray-100'}`}
                    onClick={() => setTextSize(s)}
                    data-testid={`text-size-${s}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Page Thumbnails Sidebar */}
          <div className="w-28 bg-white border-r border-[var(--border-light)] shrink-0 hidden md:block">
            <div className="px-2 py-3">
              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)] font-medium px-1">Pages</span>
            </div>
            <ScrollArea className="h-[calc(100vh-14rem)]">
              <div className="px-2 pb-3 space-y-2">
                {pageImages.map((img, i) => (
                  <div key={i} className="relative group">
                    <button
                      className={`page-thumb w-full rounded-lg overflow-hidden border-2 transition-all ${
                        i === currentPage ? 'border-[var(--blue-primary)] shadow-sm' : 'border-transparent hover:border-[var(--border-medium)]'
                      }`}
                      onClick={() => setCurrentPage(i)}
                      data-testid={`page-thumb-${i}`}
                    >
                      <img src={img.dataUrl} alt={`Page ${i + 1}`} className="w-full" />
                    </button>
                    <span className="text-[9px] text-center block text-[var(--ink-muted)] mt-1">{i + 1}</span>
                    {totalPages > 1 && (
                      <button
                        className="absolute -top-1 -right-1 w-5 h-5 bg-[var(--red-signal)] text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => { e.stopPropagation(); handleRemovePage(i); }}
                        data-testid={`remove-page-${i}`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>

          {/* Canvas Area */}
          <div className="flex-1 overflow-auto bg-gray-100 relative" ref={containerRef}>
            <div className="flex justify-center p-8">
              {currentImg && (
                <div className="pdf-canvas-container shadow-lg rounded-sm bg-white" style={{ width: currentImg.width * zoom, height: currentImg.height * zoom }}>
                  <img
                    src={currentImg.dataUrl}
                    alt={`Page ${currentPage + 1}`}
                    style={{ width: currentImg.width * zoom, height: currentImg.height * zoom }}
                    draggable={false}
                  />
                  <canvas
                    ref={overlayRef}
                    className="annotation-layer"
                    style={{ cursor: activeTool === TOOLS.SELECT ? 'default' : activeTool === TOOLS.TEXT ? 'text' : 'crosshair' }}
                    onMouseDown={handleCanvasMouseDown}
                    onMouseMove={handleCanvasMouseMove}
                    onMouseUp={handleCanvasMouseUp}
                    onMouseLeave={() => { if (isDrawing) handleCanvasMouseUp({ clientX: 0, clientY: 0 }); }}
                    data-testid="annotation-canvas"
                  />
                  {/* Text input overlay */}
                  {textInput.active && (
                    <div
                      className="absolute z-20"
                      style={{ left: textInput.x * zoom, top: (textInput.y - textSize) * zoom }}
                    >
                      <div className="flex items-center gap-1 bg-white shadow-lg rounded-lg border border-[var(--border-light)] p-1">
                        <input
                          autoFocus
                          type="text"
                          value={textInput.text}
                          onChange={(e) => setTextInput(prev => ({ ...prev, text: e.target.value }))}
                          onKeyDown={(e) => { if (e.key === "Enter") handleTextSubmit(); if (e.key === "Escape") setTextInput({ active: false, x: 0, y: 0, text: "" }); }}
                          className="px-2 py-1 text-sm outline-none min-w-[120px]"
                          style={{ fontSize: textSize * zoom, color: textColor }}
                          placeholder="Type here..."
                          data-testid="text-annotation-input"
                        />
                        <button onClick={handleTextSubmit} className="p-1 hover:bg-gray-100 rounded" data-testid="text-annotation-confirm">
                          <FileText className="w-3.5 h-3.5 text-[var(--blue-primary)]" />
                        </button>
                        <button onClick={() => setTextInput({ active: false, x: 0, y: 0, text: "" })} className="p-1 hover:bg-gray-100 rounded">
                          <X className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Panel - Annotations List */}
          <div className="w-56 bg-white border-l border-[var(--border-light)] shrink-0 hidden lg:flex flex-col">
            <div className="px-4 py-3 border-b border-[var(--border-light)]">
              <span className="text-xs uppercase tracking-wider text-[var(--ink-muted)] font-medium">
                Annotations ({annotations.filter(a => a.page === currentPage).length})
              </span>
            </div>
            <ScrollArea className="flex-1 px-3 py-2">
              {annotations.filter(a => a.page === currentPage).length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] text-center py-6">No annotations on this page</p>
              ) : (
                <div className="space-y-1.5">
                  {annotations.filter(a => a.page === currentPage).map(ann => (
                    <div key={ann.id} className="flex items-center gap-2 p-2 rounded-lg hover:bg-gray-50 group" data-testid={`annotation-item-${ann.id}`}>
                      <div className="w-6 h-6 rounded bg-gray-100 flex items-center justify-center shrink-0">
                        {ann.type === "text" && <Type className="w-3 h-3" />}
                        {ann.type === "highlight" && <Highlighter className="w-3 h-3" />}
                        {ann.type === "draw" && <Pen className="w-3 h-3" />}
                        {ann.type === "signature" && <PenTool className="w-3 h-3" />}
                      </div>
                      <span className="text-xs truncate flex-1">
                        {ann.type === "text" ? ann.text : ann.type}
                      </span>
                      <button
                        className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-50 rounded transition-opacity"
                        onClick={() => removeAnnotation(ann.id)}
                        data-testid={`delete-annotation-${ann.id}`}
                      >
                        <Trash2 className="w-3 h-3 text-[var(--red-signal)]" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        </div>

        {/* Signature Modal */}
        <SignatureModal
          open={showSignatureModal}
          onClose={() => setShowSignatureModal(false)}
          onPlace={handleSignaturePlace}
        />
      </div>
    </TooltipProvider>
  );
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  } : { r: 0, g: 0, b: 0 };
}
