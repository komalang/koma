/**
 * Reuse an explicitly selected browser without changing Playwright's default when unset.
 * Software Skia rasterization (`--disable-gpu`) avoids nondeterministic GPU mipmap/cache
 * resampling differences when rasterizing large scaled PNGs in `koma export --to png`.
 */
export function browserLaunchOptions(
  executablePath = process.env.KOMA_CHROMIUM_EXECUTABLE_PATH,
  options?: { deterministicRaster?: boolean },
) {
  return {
    ...(executablePath ? { executablePath } : {}),
    ...(options?.deterministicRaster ? { args: ['--disable-gpu'] } : {}),
  }
}
