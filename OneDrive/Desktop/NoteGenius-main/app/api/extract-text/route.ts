import { type NextRequest, NextResponse } from "next/server"
import fs from "fs"
import path from "path"
import os from "os"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  const tempFiles: string[] = []
  try {
    const formData = await request.formData()
    const file = formData.get("file") as File | null

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const filename = file.name
    const extension = filename.split(".").pop()?.toLowerCase()

    console.log(`Extracting text from ${filename} (${extension}), size: ${buffer.length} bytes`)

    let extractedText = ""

    if (extension === "pdf") {
      try {
        console.log("Attempting to load pdf-parse (core bypass)...")
        // Bypass the index.js which causes ENOENT errors in some environments
        const pdf = require("pdf-parse/lib/pdf-parse.js")

        // Use any cast to bypass strict Buffer/Uint8Array typing for this specific legacy library
        const data = await (pdf as any)(buffer)
        extractedText = data.text
        console.log(`PDF text extracted. Length: ${extractedText?.length || 0}`)
      } catch (pdfError: any) {
        console.error("PDF parse error details:", pdfError)
        throw new Error(`PDF extraction failed: ${pdfError.message}`)
      }
    } else if (extension === "docx") {
      try {
        console.log("Attempting to load mammoth...")
        const mammoth = require("mammoth")
        const result = await mammoth.extractRawText({ buffer })
        extractedText = result.value
        console.log(`DOCX text extracted. Length: ${extractedText?.length || 0}`)
      } catch (docxError: any) {
        console.error("DOCX parse error details:", docxError)
        throw new Error(`DOCX extraction failed: ${docxError.message}`)
      }
    } else if (extension === "pptx") {
      try {
        console.log("Attempting to load pptx-content-extractor...")
        const pptxModule = require("pptx-content-extractor")
        const extractPptx = pptxModule.extractPptx || pptxModule.default?.extractPptx || pptxModule

        const tempPath = path.join(os.tmpdir(), `temp-${Date.now()}-${filename}`)
        fs.writeFileSync(tempPath, buffer)
        tempFiles.push(tempPath)

        const result = await extractPptx(tempPath)
        extractedText = result.slides?.map((slide: any) => slide.text).join("\n") || ""
        console.log(`PPTX text extracted. Length: ${extractedText?.length || 0}`)
      } catch (pptxError: any) {
        console.error("PPTX parse error details:", pptxError)
        throw new Error(`PPTX extraction failed: ${pptxError.message}`)
      }
    } else {
      return NextResponse.json({ error: "Unsupported file type" }, { status: 400 })
    }

    if (!extractedText || !extractedText.trim()) {
      return NextResponse.json({ error: "No text could be extracted from the file" }, { status: 400 })
    }

    return NextResponse.json({
      text: extractedText,
      filename: filename,
    })
  } catch (error: any) {
    console.error("Global extraction error:", error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  } finally {
    // Cleanup temp files
    tempFiles.forEach((file) => {
      if (fs.existsSync(file)) {
        try {
          fs.unlinkSync(file)
        } catch (e) {
          console.error("Failed to delete temp file:", file, e)
        }
      }
    })
  }
}
