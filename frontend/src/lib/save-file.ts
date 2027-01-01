/** Saves the body of a response as a file; a refused request throws. */
export async function saveFile(
  response: Response,
  name: string,
): Promise<void> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
