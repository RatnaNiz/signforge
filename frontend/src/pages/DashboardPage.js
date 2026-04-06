import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import axios from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  FileText,
  Upload,
  Plus,
  Trash2,
  Download,
  Edit3,
  MoreVertical,
  LogOut,
  User,
  Merge,
  Search,
  FileUp,
  Clock,
  ChevronDown,
  X,
  Check,
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showMerge, setShowMerge] = useState(false);
  const [mergeSelection, setMergeSelection] = useState([]);
  const [mergeName, setMergeName] = useState("merged.pdf");
  const [merging, setMerging] = useState(false);
  const fileInputRef = useRef(null);

  const fetchDocuments = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/documents`, { withCredentials: true });
      setDocuments(data);
    } catch (err) {
      if (err.response?.status === 401) return;
      toast.error("Failed to load documents");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchDocuments(); }, [fetchDocuments]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error("Only PDF files are supported");
      return;
    }
    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      await axios.post(`${API}/documents/upload`, formData, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" }
      });
      toast.success("Document uploaded");
      fetchDocuments();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (docId) => {
    try {
      await axios.delete(`${API}/documents/${docId}`, { withCredentials: true });
      toast.success("Document deleted");
      setDocuments(prev => prev.filter(d => d.id !== docId));
    } catch {
      toast.error("Delete failed");
    }
  };

  const handleDownload = async (doc) => {
    try {
      const response = await axios.get(`${API}/documents/${doc.id}/download`, {
        withCredentials: true,
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.original_filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Download failed");
    }
  };

  const handleMerge = async () => {
    if (mergeSelection.length < 2) {
      toast.error("Select at least 2 documents");
      return;
    }
    setMerging(true);
    try {
      await axios.post(`${API}/documents/merge`, {
        document_ids: mergeSelection,
        output_name: mergeName
      }, { withCredentials: true });
      toast.success("Documents merged");
      setShowMerge(false);
      setMergeSelection([]);
      fetchDocuments();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Merge failed");
    } finally {
      setMerging(false);
    }
  };

  const filteredDocs = documents.filter(d =>
    d.original_filename.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatDate = (dateStr) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  return (
    <div className="min-h-screen bg-[var(--surface)]" style={{ fontFamily: "var(--font-body)" }}>
      {/* Top Nav */}
      <header className="bg-white border-b border-[var(--border-light)] sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--blue-primary)] flex items-center justify-center">
              <FileText className="w-4 h-4 text-white" />
            </div>
            <span className="text-lg font-medium tracking-tight" style={{ fontFamily: "var(--font-heading)" }}>
              SignForge
            </span>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="flex items-center gap-2 h-9 px-3" data-testid="user-menu-btn">
                <div className="w-7 h-7 rounded-full bg-[var(--blue-light)] text-[var(--blue-primary)] flex items-center justify-center text-xs font-semibold">
                  {user?.name?.[0]?.toUpperCase() || "U"}
                </div>
                <span className="text-sm hidden sm:inline">{user?.name || "User"}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem disabled className="text-xs text-[var(--ink-muted)]">
                <User className="w-3.5 h-3.5 mr-2" /> {user?.email}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={logout} className="text-[var(--red-signal)]" data-testid="logout-btn">
                <LogOut className="w-3.5 h-3.5 mr-2" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Top Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-medium" style={{ fontFamily: "var(--font-heading)" }}>
              Documents
            </h1>
            <p className="text-sm text-[var(--ink-muted)] mt-1">
              {documents.length} document{documents.length !== 1 ? "s" : ""} in your library
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              onClick={() => setShowMerge(true)}
              className="h-10 px-4 text-sm"
              data-testid="merge-docs-btn"
              disabled={documents.length < 2}
            >
              <Merge className="w-4 h-4 mr-2" /> Merge
            </Button>
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="h-10 px-5 bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white text-sm"
              data-testid="upload-doc-btn"
            >
              {uploading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
              ) : (
                <Upload className="w-4 h-4 mr-2" />
              )}
              {uploading ? "Uploading..." : "Upload PDF"}
            </Button>
            <input ref={fileInputRef} type="file" accept=".pdf" className="hidden" onChange={handleUpload} data-testid="file-input" />
          </div>
        </div>

        {/* Search */}
        <div className="relative mb-6">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]" />
          <Input
            placeholder="Search documents..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 h-10 max-w-md"
            data-testid="search-docs-input"
          />
        </div>

        {/* Document Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-[var(--blue-primary)] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--blue-light)] flex items-center justify-center mb-4">
              <FileUp className="w-7 h-7 text-[var(--blue-primary)]" />
            </div>
            <h3 className="text-lg font-medium mb-2" style={{ fontFamily: "var(--font-heading)" }}>
              {searchQuery ? "No documents found" : "No documents yet"}
            </h3>
            <p className="text-sm text-[var(--ink-muted)] mb-6 max-w-sm">
              {searchQuery ? "Try a different search term" : "Upload your first PDF to get started with editing and signing"}
            </p>
            {!searchQuery && (
              <Button
                onClick={() => fileInputRef.current?.click()}
                className="bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white"
                data-testid="upload-first-doc-btn"
              >
                <Plus className="w-4 h-4 mr-2" /> Upload your first PDF
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredDocs.map((doc, i) => (
              <div
                key={doc.id}
                className={`doc-card bg-white rounded-xl border border-[var(--border-light)] p-5 cursor-pointer animate-fade-in stagger-${(i % 4) + 1}`}
                onClick={() => navigate(`/editor/${doc.id}`)}
                data-testid={`doc-card-${doc.id}`}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="w-11 h-11 rounded-lg bg-[var(--red-light)] flex items-center justify-center">
                    <FileText className="w-5 h-5 text-[var(--red-signal)]" />
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="h-8 w-8" data-testid={`doc-menu-${doc.id}`}>
                        <MoreVertical className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); navigate(`/editor/${doc.id}`); }} data-testid={`doc-edit-${doc.id}`}>
                        <Edit3 className="w-3.5 h-3.5 mr-2" /> Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleDownload(doc); }} data-testid={`doc-download-${doc.id}`}>
                        <Download className="w-3.5 h-3.5 mr-2" /> Download
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={(e) => { e.stopPropagation(); handleDelete(doc.id); }}
                        className="text-[var(--red-signal)]"
                        data-testid={`doc-delete-${doc.id}`}
                      >
                        <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <h3 className="text-sm font-medium truncate mb-1" title={doc.original_filename}>
                  {doc.original_filename}
                </h3>
                <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
                  <span>{doc.page_count} page{doc.page_count !== 1 ? "s" : ""}</span>
                  <span>{formatSize(doc.size)}</span>
                </div>
                <div className="flex items-center gap-1.5 mt-3 text-xs text-[var(--ink-muted)]">
                  <Clock className="w-3 h-3" />
                  <span>{formatDate(doc.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Merge Dialog */}
      <Dialog open={showMerge} onOpenChange={setShowMerge}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle style={{ fontFamily: "var(--font-heading)" }}>Merge Documents</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Output filename</label>
              <Input
                value={mergeName}
                onChange={(e) => setMergeName(e.target.value)}
                placeholder="merged.pdf"
                data-testid="merge-name-input"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">
                Select documents to merge ({mergeSelection.length} selected)
              </label>
              <ScrollArea className="h-52 border rounded-lg p-2">
                {documents.map(doc => (
                  <div
                    key={doc.id}
                    className={`flex items-center gap-3 p-2.5 rounded-lg cursor-pointer transition-colors ${
                      mergeSelection.includes(doc.id) ? 'bg-[var(--blue-light)]' : 'hover:bg-gray-50'
                    }`}
                    onClick={() => {
                      setMergeSelection(prev =>
                        prev.includes(doc.id) ? prev.filter(id => id !== doc.id) : [...prev, doc.id]
                      );
                    }}
                    data-testid={`merge-select-${doc.id}`}
                  >
                    <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
                      mergeSelection.includes(doc.id)
                        ? 'bg-[var(--blue-primary)] border-[var(--blue-primary)] text-white'
                        : 'border-[var(--border-medium)]'
                    }`}>
                      {mergeSelection.includes(doc.id) && <Check className="w-3 h-3" />}
                    </div>
                    <FileText className="w-4 h-4 text-[var(--red-signal)]" />
                    <span className="text-sm truncate flex-1">{doc.original_filename}</span>
                  </div>
                ))}
              </ScrollArea>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowMerge(false)}>Cancel</Button>
            <Button
              onClick={handleMerge}
              disabled={mergeSelection.length < 2 || merging}
              className="bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white"
              data-testid="merge-confirm-btn"
            >
              {merging ? "Merging..." : `Merge ${mergeSelection.length} files`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
