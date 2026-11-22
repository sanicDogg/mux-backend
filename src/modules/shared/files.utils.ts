export function getPreviewMimeType(mimeType: string, fileName: string): string {
  const textExtensions =
    /\.(txt|md|json|ts|tsx|js|jsx|py|go|rs|html|css|scss|xml|yaml|yml|toml|ini|env|sh|log|sql|svelte|vue)$/i;

  if (textExtensions.test(fileName) || mimeType.startsWith('text/')) {
    return 'text/plain; charset=utf-8';
  }

  if (
    mimeType.startsWith('image/') ||
    mimeType === 'application/pdf' ||
    mimeType.startsWith('video/') ||
    mimeType.startsWith('audio/')
  ) {
    return mimeType;
  }

  return 'text/plain; charset=utf-8';
}
