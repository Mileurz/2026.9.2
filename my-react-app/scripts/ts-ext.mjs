export async function resolve(specifier, context, next) {
  if ((specifier.startsWith('.') || specifier.startsWith('file:')) && !/\.(ts|js|mjs|json)$/.test(specifier)) {
    return next(`${specifier}.ts`, context)
  }
  return next(specifier, context)
}
