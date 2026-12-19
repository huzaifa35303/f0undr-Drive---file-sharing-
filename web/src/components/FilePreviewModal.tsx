"use client";

import React, { useEffect, useState } from "react";
import { Download, FileText, Share2, X } from "lucide-react";
import { DriveFile, formatBytes, isTextMime } from "@/lib/format";
import { TextPreviewSkeleton, InlineSpinner } from "./LoadingUI";

export type PreviewFile = Pick<DriveFile,"id"|"name"|"mime_type"|"size_bytes">;

interface FilePreviewModalProps {
  file: PreviewFile | null;
  shareToken?: string;
  sharePassword?: string;
  onClose: () => void;
  onShare?: (file: PreviewFile) => void;
}

export function FilePreviewModal({
  file,
  shareToken,
  sharePassword,
  onClose,
  onShare,
}: FilePreviewModalProps) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(true);
  const [ready,setReady]=useState("");
  const [failed,setFailed]=useState("");

  const query = new URLSearchParams();
  if (shareToken) query.set("shareToken", shareToken);
  if (sharePassword) query.set("sharePassword", sharePassword);
  const baseQuery = query.toString();

  const contentUrl = file ? `/api/files/${file.id}/content${baseQuery ? `?${baseQuery}` : ""}` : "";
  const downloadQuery = new URLSearchParams(query);
  downloadQuery.set("download", "1");
  const downloadUrl = file ? `/api/files/${file.id}/content?${downloadQuery.toString()}` : "";

  useEffect(() => {
    if (!file) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [file, onClose]);

  useEffect(() => {
    if (!file) {
      setTextContent(null);
      return;
    }
    if (!isTextMime(file.mime_type, file.name)) {
      setTextContent(null);
      return;
    }
    setLoadingText(true);
    const controller=new AbortController();
    fetch(contentUrl,{signal:controller.signal})
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("Failed"))))
      .then((txt) => {if(!controller.signal.aborted)setTextContent(txt)})
      .catch(() => {if(!controller.signal.aborted)setTextContent("Unable to load text preview.")})
      .finally(() => {if(!controller.signal.aborted)setLoadingText(false)});
    return ()=>controller.abort();
  }, [file, contentUrl]);

  if (!file) return null;

  const isImage = file.mime_type.startsWith("image/");
  const isVideo = file.mime_type.startsWith("video/");
  const isAudio = file.mime_type.startsWith("audio/");
  const isPdf = file.mime_type === "application/pdf";
  const isText = isTextMime(file.mime_type, file.name);
  const waiting = (isImage||isVideo||isAudio||isPdf)&&ready!==contentUrl;
  const loaded=()=>setReady(contentUrl);
  const failedLoad=()=>setFailed(contentUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.name}`}
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between px-4 sm:px-6 py-3 bg-[#111827] text-white border-b border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 pr-4">
          <div className="text-sm font-medium truncate">{file.name}</div>
          <div className="text-xs text-gray-400">
            {formatBytes(file.size_bytes)} · {file.mime_type}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onShare && (
            <button
              type="button"
              onClick={() => onShare(file)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
          )}
          <a
            href={downloadUrl}
            className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 sm:p-8 flex items-center justify-center">
        {waiting&&<div className="absolute flex items-center gap-2 text-white pointer-events-none" role="status">
          {failed===contentUrl?"Preview unavailable. Try downloading the file.":<><InlineSpinner/> Loading preview…</>}
        </div>}
        {isImage && (
          <img onLoad={loaded} onError={failedLoad} decoding="async"
            style={{opacity:waiting?0:1}}
            src={contentUrl}
            alt={file.name}
            onClick={(e) => e.stopPropagation()}
            className="fd-media max-w-full max-h-[82vh] rounded-lg shadow-2xl object-contain bg-white"
          />
        )}

        {isVideo && (
          <video onLoadedData={loaded} onError={failedLoad}
            style={{opacity:waiting?0:1}}
            src={contentUrl}
            controls
            autoPlay
            onClick={(e) => e.stopPropagation()}
            className="fd-media max-w-full max-h-[82vh] rounded-lg shadow-2xl bg-black"
          />
        )}

        {isAudio && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{opacity:waiting?0:1}} className="fd-media w-full max-w-lg bg-[var(--surface)] rounded-2xl p-6 shadow-xl"
          >
            <div className="text-sm font-medium text-[var(--ink)] mb-4 truncate">{file.name}</div>
            <audio onLoadedMetadata={loaded} onError={failedLoad} src={contentUrl} controls className="w-full" />
          </div>
        )}

        {isPdf && (
          <iframe onLoad={loaded} onError={failedLoad}
            style={{opacity:waiting?0:1}}
            src={contentUrl}
            title={file.name}
            onClick={(e) => e.stopPropagation()}
            className="fd-media w-full max-w-5xl h-[82vh] rounded-lg bg-white shadow-2xl"
          />
        )}

        {isText && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[82vh] overflow-auto bg-[var(--surface)] rounded-xl border border-[var(--line)] p-6 shadow-2xl"
          >
            {loadingText ? (
              <TextPreviewSkeleton />
            ) : (
              <pre
                className="text-xs sm:text-sm text-[var(--ink)] whitespace-pre-wrap break-words leading-relaxed"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {textContent}
              </pre>
            )}
          </div>
        )}

        {!isImage && !isVideo && !isAudio && !isPdf && !isText && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--surface)] rounded-2xl p-8 max-w-md w-full text-center shadow-xl"
          >
            <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto mb-4">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-[var(--ink)] break-all">{file.name}</h3>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              No inline preview for {file.mime_type} ({formatBytes(file.size_bytes)}).
            </p>
            <a
              href={downloadUrl}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download file</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
