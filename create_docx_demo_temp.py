from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
from xml.sax.saxutils import escape


path = Path(r"C:\Users\DELL\AppData\Local\Temp\plane-docx-demo-issue-drafts.docx")
paragraphs = [
    "Demo project requirements: Employee leave request workflow.",
    "Employees can submit a leave request with a start date, end date, and reason.",
    "The system must reject dates that overlap an existing approved leave request.",
    "Managers can approve or reject pending requests and provide a decision note.",
    "Acceptance criteria:",
    "1. Reject a request when the employee has insufficient leave balance.",
    "2. Show a clear validation message when the date range overlaps approved leave.",
    "3. Record the manager decision and timestamp in the request history.",
]
body = "".join(
    f'<w:p><w:r><w:t xml:space="preserve">{escape(line)}</w:t></w:r></w:p>' for line in paragraphs
)
document = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>'''
with ZipFile(path, "w", ZIP_DEFLATED) as doc:
    doc.writestr(
        "[Content_Types].xml",
        '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>''',
    )
    doc.writestr(
        "_rels/.rels",
        '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>''',
    )
    doc.writestr("word/document.xml", document)
print(f"Created {path.name} ({path.stat().st_size} bytes)")
