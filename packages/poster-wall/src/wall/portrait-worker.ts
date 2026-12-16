/** Decode the high-resolution portrait outside the gesture and animation event loop. */
self.onmessage = async (event: MessageEvent<string>) => {
  try {
    const response = await fetch(event.data)
    if (!response.ok) throw new Error('Could not load portrait bitmap')
    const image = await createImageBitmap(await response.blob())
    self.postMessage(image, { transfer: [image] })
  } catch {
    self.postMessage(null)
  }
}

export {}
