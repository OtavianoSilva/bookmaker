export const dynamic = "force-dynamic";
export const metadata = { icons: { icon: "data:," } };

export default function ViewerPocPage() {
  return <main style={{ height: "100vh", margin: 0, background: "#e8e6df" }}>
    <iframe
      id="preview-poc-viewer"
      title="Vivliostyle Viewer POC 6A"
      sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
      referrerPolicy="no-referrer"
      style={{ display: "block", width: "100%", height: "100%", border: 0 }}
    />
  </main>;
}
