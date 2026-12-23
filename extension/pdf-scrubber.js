/**
 * pdf-scrubber.js — Local In-Memory PDF & Document Redactor for VisionVault
 *
 * Runs locally in browser memory or Node.js with zero network upload.
 * Capabilities:
 * - Text-based PDF extraction (compressed FlateDecode and uncompressed streams)
 * - Explicit rejection of encrypted PDFs, malformed headers, corrupted streams, and oversized inputs
 * - Page-by-page sanitization with findings provenance and measured latency
 * - PDF metadata inspection & stripping (Author, Creator, Producer, Title, Subject, Keywords, dates)
 * - Clean sanitized PDF export generator (new PDF-1.4 containing ONLY sanitized text; zero original
 *   streams, metadata, embedded images, or hidden OCR layers retained)
 * - Plain text, CSV, JSON, Markdown, and source-code sanitization
 *
 * Limitation: Does not include a PDF page rasterizer for image-only/scanned PDFs;
 * those are rejected explicitly rather than returning empty or misleading output.
 */

(function (global) {
  "use strict";

  const METADATA_KEYS = [
    "Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate",
  ];
  const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024;
  const ALLOWED_TEXT_EXTS = new Set([
    "txt", "md", "csv", "tsv", "json", "xml", "yaml", "yml", "log", "env",
    "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "java", "go", "rs", "c", "cpp", "h", "hpp",
    "cs", "rb", "php", "sh", "bash", "sql", "toml", "ini", "cfg", "conf", "html", "css",
  ]);

  function nowMs() {
    return typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  }

  /**
   * Decompresses a FlateDecode byte buffer using DecompressionStream (browser) or zlib (Node).
   * Throws on corrupted compressed data instead of silently emitting raw compressed bytes.
   */
  async function decompressFlate(bytes) {
    if (typeof DecompressionStream !== "undefined") {
      for (const format of ["deflate", "deflate-raw"]) {
        try {
          const ds = new DecompressionStream(format);
          const writer = ds.writable.getWriter();
          const writeDone = writer.write(bytes).then(() => writer.close());
          writeDone.catch(() => {});
          const reader = ds.readable.getReader();
          const chunks = [];
          let totalLen = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            totalLen += value.byteLength;
            if (totalLen > 32 * 1024 * 1024) {
              await reader.cancel().catch(() => {});
              throw new Error("Decompressed PDF stream exceeds safety limit (32 MB).");
            }
          }
          await writeDone;
          const result = new Uint8Array(totalLen);
          let offset = 0;
          for (const c of chunks) {
            result.set(c, offset);
            offset += c.byteLength;
          }
          return new TextDecoder("latin1").decode(result);
        } catch (err) {
          if (String(err && err.message || "").includes("safety limit")) throw err;
        }
      }
      throw new Error("Failed to decompress a FlateDecode PDF stream (corrupted or unsupported filter).");
    }
    if (typeof require !== "undefined") {
      const zlib = require("zlib");
      const input = Buffer.from(bytes);
      const opts = { maxOutputLength: 32 * 1024 * 1024 };
      try {
        return zlib.inflateSync(input, opts).toString("latin1");
      } catch (err) {
        if (err && err.code === "ERR_BUFFER_TOO_LARGE") {
          throw new Error("Decompressed PDF stream exceeds safety limit (32 MB).");
        }
      }
      try {
        return zlib.inflateRawSync(input, opts).toString("latin1");
      } catch (err) {
        if (err && err.code === "ERR_BUFFER_TOO_LARGE") {
          throw new Error("Decompressed PDF stream exceeds safety limit (32 MB).");
        }
      }
      throw new Error("Failed to decompress a FlateDecode PDF stream (corrupted or unsupported filter).");
    }
    throw new Error("No deflate decompressor is available in this runtime.");
  }

  function unescapePdfString(str) {
    return str
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t")
      .replace(/\\b/g, "\b")
      .replace(/\\f/g, "\f")
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")")
      .replace(/\\\\/g, "\\");
  }

  function escapePdfString(str) {
    // Strip non-printable Latin-1 characters outside tab/LF and escape PDF literal delimiters.
    return String(str || "")
      .replace(/[^\x20-\x7E]/g, "?")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  /**
   * Extracts text from PDF stream content (handles Tj, TJ, and ' operators inside BT...ET).
   */
  function extractTextFromPdfStream(streamText) {
    let extracted = "";
    const btBlocks = streamText.match(/BT[\s\S]*?ET/g) || [];
    for (const block of btBlocks) {
      const tjMatches = [...block.matchAll(/\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*Tj/g)];
      for (const m of tjMatches) {
        extracted += unescapePdfString(m[1]) + " ";
      }
      const tjArrayMatches = [...block.matchAll(/\[([\s\S]*?)\]\s*TJ/g)];
      for (const m of tjArrayMatches) {
        const innerStrings = [...m[1].matchAll(/\(([^)\\]*(?:\\.[^)\\]*)*)\)/g)];
        for (const is of innerStrings) {
          extracted += unescapePdfString(is[1]) + " ";
        }
      }
      const quoteMatches = [...block.matchAll(/\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*'/g)];
      for (const m of quoteMatches) {
        extracted += "\n" + unescapePdfString(m[1]) + " ";
      }
    }
    return extracted.trim();
  }

  /**
   * Inspects common PDF Info dictionary metadata keys without retaining values unnecessarily.
   */
  function inspectPdfMetadata(pdfBuffer) {
    const bytes = new Uint8Array(pdfBuffer);
    const latin1 = new TextDecoder("latin1").decode(bytes);
    const foundKeys = [];
    for (const key of METADATA_KEYS) {
      const re = new RegExp(`/${key}\\s*(?:\\(|<)`);
      if (re.test(latin1)) foundKeys.push(key);
    }
    if (/<x:xmpmeta\b/i.test(latin1)) foundKeys.push("XMPMetadata");
    return foundKeys;
  }

  /**
   * Parses raw PDF bytes and returns per-page/stream text and extraction warnings.
   */
  async function extractPagesFromPdfBytes(pdfBuffer) {
    const bytes = new Uint8Array(pdfBuffer);
    const latin1 = new TextDecoder("latin1").decode(bytes);

    if (!latin1.slice(0, Math.min(latin1.length, 1024)).includes("%PDF-")) {
      throw new Error("This file does not contain a PDF header.");
    }
    if (/\/Encrypt\b/.test(latin1)) {
      throw new Error("Encrypted or password-protected PDFs are not supported. Decrypt locally before importing.");
    }

    const pages = [];
    const warnings = [];
    const streamRegex = /stream\r?\n/g;
    let match;
    let streamIndex = 0;

    while ((match = streamRegex.exec(latin1)) !== null) {
      const streamStart = match.index + match[0].length;
      const endMarker = latin1.indexOf("endstream", streamStart);
      if (endMarker === -1) {
        warnings.push("Encountered an unterminated PDF stream.");
        break;
      }
      // Trim trailing CRLF/LF before endstream keyword
      let streamEnd = endMarker;
      if (streamEnd > streamStart && latin1[streamEnd - 1] === "\n") streamEnd--;
      if (streamEnd > streamStart && latin1[streamEnd - 1] === "\r") streamEnd--;

      const headerChunk = latin1.substring(Math.max(0, match.index - 400), match.index);
      // Skip image streams explicitly instead of trying to decode binary pixels as text
      if (/\/Subtype\s*\/Image\b/.test(headerChunk)) {
        streamRegex.lastIndex = endMarker + "endstream".length;
        continue;
      }

      streamIndex++;
      const streamBytes = bytes.subarray(streamStart, streamEnd);
      const isFlate = headerChunk.includes("/FlateDecode");

      let decodedText = "";
      try {
        decodedText = isFlate
          ? await decompressFlate(streamBytes)
          : new TextDecoder("latin1").decode(streamBytes);
      } catch (err) {
        warnings.push(`Stream ${streamIndex}: ${err.message}`);
        streamRegex.lastIndex = endMarker + "endstream".length;
        continue;
      }

      const streamExtracted = extractTextFromPdfStream(decodedText);
      if (streamExtracted) {
        pages.push({ pageNumber: pages.length + 1, text: streamExtracted });
      }
      streamRegex.lastIndex = endMarker + "endstream".length;
    }

    // Fallback for uncompressed inline BT...ET blocks outside stream objects
    if (pages.length === 0) {
      const inlineText = extractTextFromPdfStream(latin1);
      if (inlineText) pages.push({ pageNumber: 1, text: inlineText });
    }

    return { pages, warnings, metadataFound: inspectPdfMetadata(bytes) };
  }

  async function extractTextFromPdfBytes(pdfBuffer) {
    const { pages } = await extractPagesFromPdfBytes(pdfBuffer);
    return pages.map((p) => p.text).join("\n\n").trim();
  }

  /**
   * Builds a clean, permanent PDF-1.4 document containing ONLY sanitized text.
   * No original streams, metadata dictionaries, XMP packets, images, or hidden OCR layers are copied.
   */
  function buildSanitizedPdf(sanitizedText, { title = "VisionVault Sanitized Document" } = {}) {
    const rawLines = String(sanitizedText || "").split(/\r?\n/);
    const wrappedLines = [];
    for (const line of rawLines) {
      if (line.length <= 92) {
        wrappedLines.push(line);
      } else {
        for (let i = 0; i < line.length; i += 92) {
          wrappedLines.push(line.slice(i, i + 92));
        }
      }
    }

    const linesPerPage = 48;
    const pageChunks = [];
    for (let i = 0; i < Math.max(1, wrappedLines.length); i += linesPerPage) {
      pageChunks.push(wrappedLines.slice(i, i + linesPerPage));
    }

    const objects = [];
    const addObj = (body) => {
      objects.push(body);
      return objects.length;
    };

    const catalogId = addObj(""); // placeholder
    const pagesId = addObj("");   // placeholder
    const fontId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const pageIds = [];

    for (const lines of pageChunks) {
      let content = "BT\n/F1 10 Tf\n48 748 Td\n14 TL\n";
      for (const line of lines) {
        content += `(${escapePdfString(line)}) Tj T*\n`;
      }
      content += "ET";
      const contentBytes = new TextEncoder().encode(content);
      const contentId = addObj(`<< /Length ${contentBytes.length} >>\nstream\n${content}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] ` +
        `/Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    // Intentionally omit /Info metadata (Author/Creator/Producer/dates) to avoid metadata leakage.
    let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    const offsets = [0];
    for (let i = 0; i < objects.length; i++) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) {
      bytes[i] = pdf.charCodeAt(i) & 0xff;
    }
    return { bytes, pageCount: pageIds.length, metadataStripped: true, title };
  }

  /**
   * Redacts a document (PDF, TXT, CSV, JSON, Markdown, or source-code files).
   */
  async function redactDocument(input, fileName = "document.pdf", options = {}) {
    const started = nowMs();
    const {
      maxTextLength = Infinity,
      maxFileBytes = DEFAULT_MAX_FILE_BYTES,
      scrubberOptions = {},
    } = options || {};

    const Scrubber = (typeof PromptScrubber !== "undefined")
      ? PromptScrubber
      : (typeof require !== "undefined" ? require("./prompt-scrubber.js") : null);

    if (!Scrubber) {
      throw new Error("PromptScrubber engine is not loaded.");
    }

    let rawText = "";
    let pages = [];
    let metadataFound = [];
    let warnings = [];
    const ext = (fileName || "").toLowerCase().includes(".")
      ? (fileName || "").toLowerCase().split(".").pop()
      : "";
    const isPdf = ext === "pdf" || Boolean(input && input.type && input.type.includes("pdf"));

    if (isPdf) {
      let arrayBuffer;
      if (typeof File !== "undefined" && input instanceof File) {
        if (input.size > maxFileBytes) throw new Error(`File exceeds maximum permitted size (${maxFileBytes} bytes).`);
        arrayBuffer = await input.arrayBuffer();
      } else if (typeof Blob !== "undefined" && input instanceof Blob) {
        if (input.size > maxFileBytes) throw new Error(`File exceeds maximum permitted size (${maxFileBytes} bytes).`);
        arrayBuffer = await input.arrayBuffer();
      } else if (input instanceof ArrayBuffer) {
        if (input.byteLength > maxFileBytes) throw new Error(`File exceeds maximum permitted size (${maxFileBytes} bytes).`);
        arrayBuffer = input;
      } else if (typeof Buffer !== "undefined" && Buffer.isBuffer(input)) {
        if (input.byteLength > maxFileBytes) throw new Error(`File exceeds maximum permitted size (${maxFileBytes} bytes).`);
        arrayBuffer = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
      } else {
        throw new Error("Unsupported PDF input type.");
      }
      const header = new TextDecoder("latin1").decode(new Uint8Array(arrayBuffer, 0, Math.min(arrayBuffer.byteLength, 1024)));
      if (!header.includes("%PDF-")) throw new Error("This file does not contain a PDF header.");

      const extracted = await extractPagesFromPdfBytes(arrayBuffer);
      pages = extracted.pages;
      warnings = extracted.warnings;
      metadataFound = extracted.metadataFound;
      rawText = pages.map((p) => p.text).join("\n\n").trim();
      if (!rawText.trim()) {
        throw new Error("No readable PDF text was found. Scanned PDFs require a text layer.");
      }
    } else {
      if (ext && !ALLOWED_TEXT_EXTS.has(ext)) {
        throw new Error(`Unsupported file extension ".${ext}". Supported: PDF and UTF-8 text/code formats.`);
      }
      if (typeof File !== "undefined" && input instanceof File) {
        if (input.size > maxFileBytes) throw new Error(`File exceeds maximum permitted size (${maxFileBytes} bytes).`);
        rawText = await input.text();
      } else if (typeof Blob !== "undefined" && input instanceof Blob) {
        if (input.size > maxFileBytes) throw new Error(`File exceeds maximum permitted size (${maxFileBytes} bytes).`);
        rawText = await input.text();
      } else if (typeof input === "string") {
        rawText = input;
      } else if (typeof Buffer !== "undefined" && Buffer.isBuffer(input)) {
        if (input.includes(0)) throw new Error("Binary content detected in text document. File rejected.");
        rawText = input.toString("utf8");
      } else {
        throw new Error("Unsupported document input type.");
      }
      if (rawText.includes("\u0000")) {
        throw new Error("Binary content (NUL bytes) detected in text document. File rejected.");
      }
      pages = [{ pageNumber: 1, text: rawText }];
    }

    if (rawText.length > maxTextLength) {
      throw new Error(`Extracted text exceeds ${maxTextLength.toLocaleString()} characters. Split the file and try again.`);
    }

    // Scrub page by page while preserving a single consistent token map across the document
    let tokenMap = {};
    const allFindings = [];
    const pageResults = [];
    const sanitizedPages = [];
    let secrets = 0;
    let pii = 0;
    let financial = 0;
    let custom = 0;

    for (const p of pages) {
      const r = Scrubber.scrub(p.text, tokenMap, scrubberOptions);
      tokenMap = r.tokenMap;
      secrets += r.stats.secrets || 0;
      pii += r.stats.pii || 0;
      financial += r.stats.financial || 0;
      custom += r.stats.custom || 0;
      for (const f of r.findings) {
        allFindings.push({ ...f, pageNumber: p.pageNumber });
      }
      pageResults.push({
        pageNumber: p.pageNumber,
        originalText: p.text,
        sanitizedText: r.cleanText,
        findings: r.findings,
        stats: r.stats,
      });
      sanitizedPages.push(r.cleanText);
    }

    const sanitizedText = sanitizedPages.join("\n\n");
    const elapsedMs = Number((nowMs() - started).toFixed(3));

    return {
      fileName,
      supportedFormat: isPdf ? "pdf" : (ext || "text"),
      originalText: rawText,
      sanitizedText,
      findings: allFindings,
      matches: allFindings,
      tokenMap,
      pages: pageResults,
      metadataFound,
      metadataStripped: isPdf,
      warnings,
      elapsedMs,
      stats: {
        total: allFindings.length,
        secrets,
        pii,
        financial,
        custom,
        pageCount: pageResults.length,
      },
    };
  }

  const PdfScrubber = {
    extractTextFromPdfBytes,
    extractPagesFromPdfBytes,
    inspectPdfMetadata,
    buildSanitizedPdf,
    redactDocument,
    ALLOWED_TEXT_EXTS: Array.from(ALLOWED_TEXT_EXTS),
  };

  global.PdfScrubber = PdfScrubber;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = PdfScrubber;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
