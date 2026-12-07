const basePath = document.querySelector<HTMLMetaElement>('meta[name="scribeops-base-path"]')?.content ?? '';

export const sitePath = (absolutePath: string) => basePath + absolutePath;
export const currentPath = location.pathname.slice(basePath.length) || '/';
