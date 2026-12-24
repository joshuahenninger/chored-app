/** Wide enough for the largest face on a sharp screen. */
const SIZE = 256;

/**
 * Crops the middle of a photo to a small square JPEG, as base64. Drawing it again leaves out everything
 * else in the file, such as where it was taken. It throws when the device can't open the file.
 */
export async function shrinkPhoto(file: File): Promise<string> {
	const image = await createImageBitmap(file);
	const side = Math.min(image.width, image.height);
	const canvas = document.createElement('canvas');
	canvas.width = SIZE;
	canvas.height = SIZE;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('This browser has no canvas.');
	context.fillStyle = '#fff';
	context.fillRect(0, 0, SIZE, SIZE);
	context.imageSmoothingQuality = 'high';
	context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
	image.close();
	return canvas.toDataURL('image/jpeg', 0.85).replace(/^.*,/, '');
}
