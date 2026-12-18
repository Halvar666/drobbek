"""Map internal Firefox numbers to public Drobbek release labels."""
import re

NUMERIC = re.compile(r"(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){0,3}")


def version_tuple(version):
    if not isinstance(version, str) or not NUMERIC.fullmatch(version):
        raise ValueError(f"Expected a numeric Firefox version: {version!r}")
    parts = tuple(map(int, version.split(".")))
    return parts + (0,) * (4 - len(parts))


def public_version(version):
    version_tuple(version)
    parts = version.split(".")
    if len(parts) != 4:
        return version
    base = ".".join(parts[:3])
    n = int(parts[3])
    if base == "2.0.0":
        if n == 1:
            return base + "b1"
        if 2 <= n <= 8:
            return base + "b2a" + str(n - 1)
        if n == 9:
            return base + "b2"
        if 10 <= n <= 17:
            return base + "b3a" + str(n - 9)
    if n == 10000:
        return base
    beta, alpha = divmod(n, 100)
    if 1 <= beta <= 99 and 1 <= alpha <= 99:
        return base + "b" + str(beta) + ("" if alpha == 99 else "a" + str(alpha))
    return version


def release_label(manifest):
    label = public_version(manifest["version"])
    if not manifest["description"].startswith("Drobbek MOD " + label + " "):
        raise ValueError("Manifest description and public version disagree")
    return label
