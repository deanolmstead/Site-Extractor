import React, { useState } from 'react';
import { Download, FileText, Image as ImageIcon, Loader2, Globe, AlertCircle } from 'lucide-react';

export default function App() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ markdown: string; imageUrls: string[]; title: string } | null>(null);
  const [downloadingImages, setDownloadingImages] = useState(false);

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url) return;

    try {
      setLoading(true);
      setError('');
      setResult(null);

      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to extract data');
      }

      setResult(data);
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!result) return;
    const blob = new Blob([result.markdown], { type: 'text/markdown' });
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${result.title.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'extracted'}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);
  };

  const handleDownloadImages = async () => {
    if (!result || result.imageUrls.length === 0) return;

    try {
      setDownloadingImages(true);
      const response = await fetch('/api/zip-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: result.imageUrls, sourceUrl: url }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to download images');
      }

      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${result.title.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'images'}_images.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      alert(err.message || 'Failed to download images');
    } finally {
      setDownloadingImages(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      <header className="bg-white border-b border-zinc-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-indigo-600 p-2 rounded-lg text-white">
              <Globe className="w-5 h-5" />
            </div>
            <h1 className="font-semibold text-lg tracking-tight">Site Extractor</h1>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="max-w-2xl mx-auto text-center mb-12">
          <h2 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl mb-4">
            Extract content from any website
          </h2>
          <p className="text-lg text-zinc-600">
            Enter a URL to instantly extract its main text content as Markdown and download all images in a ZIP file. Perfect for site migrations and content audits.
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-zinc-200 p-6 sm:p-8 mb-8">
          <form onSubmit={handleExtract} className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1 relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Globe className="h-5 w-5 text-zinc-400" />
              </div>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                className="block w-full pl-10 pr-3 py-3 border border-zinc-300 rounded-xl focus:ring-2 focus:ring-indigo-600 focus:border-transparent bg-zinc-50 text-zinc-900 placeholder-zinc-400 transition-shadow"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !url}
              className="inline-flex items-center justify-center px-6 py-3 border border-transparent text-base font-medium rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="animate-spin -ml-1 mr-2 h-5 w-5" />
                  Extracting...
                </>
              ) : (
                'Extract Data'
              )}
            </button>
          </form>

          {error && (
            <div className="mt-4 p-4 bg-red-50 rounded-xl border border-red-100 flex items-start gap-3 text-red-800">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}
        </div>

        {result && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white rounded-2xl shadow-sm border border-zinc-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-zinc-900 truncate" title={result.title}>
                    {result.title}
                  </h3>
                  <p className="text-sm text-zinc-500 mt-1">
                    Found {result.imageUrls.length} images
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    onClick={handleDownloadMarkdown}
                    className="inline-flex items-center px-4 py-2 border border-zinc-300 rounded-lg text-sm font-medium text-zinc-700 bg-white hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-600 transition-colors shadow-sm"
                  >
                    <FileText className="w-4 h-4 mr-2 text-zinc-500" />
                    Download Markdown
                  </button>
                  <button
                    onClick={handleDownloadImages}
                    disabled={downloadingImages || result.imageUrls.length === 0}
                    className="inline-flex items-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-zinc-900 hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-zinc-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                  >
                    {downloadingImages ? (
                      <Loader2 className="animate-spin w-4 h-4 mr-2" />
                    ) : (
                      <ImageIcon className="w-4 h-4 mr-2" />
                    )}
                    Download Images ZIP
                  </button>
                </div>
              </div>
              
              <div className="p-6 space-y-6">
                <div className="bg-zinc-50 rounded-xl border border-zinc-200 p-4 max-h-[500px] overflow-y-auto">
                  <pre className="text-sm font-mono text-zinc-800 whitespace-pre-wrap break-words">
                    {result.markdown || 'No text content found.'}
                  </pre>
                </div>

                {result.imageUrls.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-zinc-900 mb-3">Found Images ({result.imageUrls.length})</h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {result.imageUrls.slice(0, 10).map((url, i) => (
                        <div key={i} className="aspect-square rounded-lg border border-zinc-200 bg-zinc-50 overflow-hidden relative group">
                          <img 
                            src={url} 
                            alt={`Extracted image ${i + 1}`} 
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/fallback/200/200';
                            }}
                          />
                        </div>
                      ))}
                      {result.imageUrls.length > 10 && (
                        <div className="aspect-square rounded-lg border border-zinc-200 bg-zinc-50 flex items-center justify-center text-zinc-500 text-sm font-medium">
                          +{result.imageUrls.length - 10} more
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
