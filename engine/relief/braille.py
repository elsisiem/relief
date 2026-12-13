"""UEB Grade 1 (uncontracted) Braille: text <-> cells.

A cell is an int bitmask: dot1=1, dot2=2, dot3=4, dot4=8, dot5=16, dot6=32 (same as Unicode U+2800 offset).
Dots 1-2-3 are the left column top->bottom, 4-5-6 the right column.
"""


def _c(dots: str) -> int:
    m = 0
    for d in dots:
        m |= 1 << (int(d) - 1)
    return m


LETTERS = {
    "a": "1", "b": "12", "c": "14", "d": "145", "e": "15", "f": "124", "g": "1245", "h": "125", "i": "24",
    "j": "245", "k": "13", "l": "123", "m": "134", "n": "1345", "o": "135", "p": "1234", "q": "12345",
    "r": "1235", "s": "234", "t": "2345", "u": "136", "v": "1236", "w": "2456", "x": "1346", "y": "13456",
    "z": "1356",
}
LETTER = {k: _c(v) for k, v in LETTERS.items()}
LETTER_REV = {v: k for k, v in LETTER.items()}
DIGIT_LETTER = dict(zip("1234567890", "abcdefghij"))
LETTER_DIGIT = {v: k for k, v in DIGIT_LETTER.items()}

NUM = _c("3456")      # numeric indicator
CAP = _c("6")         # capital letter indicator (doubled = capitalised word)
G1 = _c("56")         # grade 1 indicator (letter a-j right after a number)
SPACE = 0

# single- and multi-cell symbols (UEB)
SYMBOLS = {
    ",": ("2",), ".": ("256",), "?": ("236",), "!": ("235",), "'": ("3",), ":": ("25",), ";": ("23",),
    "-": ("36",),                     # hyphen
    "−": ("5", "36"),                 # minus (also used for '-' before a digit or between spaces)
    "(": ("5", "126"), ")": ("5", "345"), "/": ("456", "34"), "+": ("5", "235"), "=": ("5", "2356"),
    "×": ("5", "236"), "*": ("5", "35"), "%": ("46", "356"), "^": ("35",),  # ^ = superscript indicator
    "&": ("4", "12346"), "#": ("456", "1456"), "°": ("45", "245"), "÷": ("5", "34"), '"': ("6", "2356"),
    "<": ("4", "126"), ">": ("4", "345"),
}
_NORMAL = {"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", "²": "^2", "³": "^3", "·": "×", "\u00a0": " "}


def normalize(text: str) -> str:
    import unicodedata
    text = "".join(_NORMAL.get(ch, ch) for ch in str(text))
    text = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in text if not unicodedata.combining(ch)).strip()
SYM = {k: tuple(_c(d) for d in v) for k, v in SYMBOLS.items()}
SYM_REV = {v: ("-" if k == "−" else k) for k, v in SYM.items()}


class BrailleError(ValueError):
    pass


def encode(text: str) -> list[int]:
    """Text -> list of cells (UEB uncontracted)."""
    text = normalize(text)
    cells: list[int] = []
    numeric = False
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        prv = text[i - 1] if i > 0 else " "
        if ch == " ":
            cells.append(SPACE)
            numeric = False
        elif ch.isdigit():
            if not numeric:
                cells.append(NUM)
                numeric = True
            cells.append(LETTER[DIGIT_LETTER[ch]])
        elif ch in ".," and numeric and nxt.isdigit():
            cells.extend(SYM[ch])
        elif ch.isalpha() and ch.lower() in LETTER:
            low = ch.lower()
            if numeric and low in "abcdefghij":
                cells.append(G1)
            numeric = False
            if ch.isupper():
                # word = run of letters around here
                j = i
                while j > 0 and text[j - 1].isalpha():
                    j -= 1
                k = i
                while k < n and text[k].isalpha():
                    k += 1
                word = text[j:k]
                if len(word) >= 2 and word.isupper():
                    if i == j:
                        cells.extend([CAP, CAP])
                else:
                    cells.append(CAP)
            cells.append(LETTER[low])
        elif ch == "-" and (nxt.isdigit() or (prv == " " and nxt == " ") or (i == 0 and nxt != "")):
            numeric = False
            cells.extend(SYM["−"])
        elif ch in SYM:
            numeric = False
            cells.extend(SYM[ch])
        else:
            raise BrailleError(f"no UEB Grade 1 cell for {ch!r} in {text!r}")
        i += 1
    return cells


def decode(cells: list[int]) -> str:
    """Cells -> text. Independent of encode(): walks the cell stream with UEB mode rules."""
    out: list[str] = []
    numeric = False
    cap_next = False
    cap_word = False
    i, n = 0, len(cells)
    while i < n:
        c = cells[i]
        two = tuple(cells[i:i + 2])
        if c == SPACE:
            out.append(" ")
            numeric = cap_word = cap_next = False
            i += 1
            continue
        if c == NUM:
            numeric = True
            i += 1
            continue
        if c == CAP and len(two) == 2 and two in SYM_REV:
            out.append(SYM_REV[two])
            numeric = False
            i += 2
            continue
        if c == CAP:
            if i + 1 < n and cells[i + 1] == CAP:
                cap_word = True
                i += 2
            else:
                cap_next = True
                i += 1
            continue
        if c == G1:
            numeric = False
            i += 1
            continue
        if numeric and c in LETTER_REV and LETTER_REV[c] in LETTER_DIGIT:
            out.append(LETTER_DIGIT[LETTER_REV[c]])
            i += 1
            continue
        if numeric and c in (SYM["."][0], SYM[","][0]) and i + 1 < n and cells[i + 1] in LETTER_REV \
                and LETTER_REV[cells[i + 1]] in LETTER_DIGIT:
            out.append("." if c == SYM["."][0] else ",")
            i += 1
            continue
        if len(two) == 2 and two in SYM_REV:
            out.append(SYM_REV[two])
            numeric = False
            i += 2
            continue
        if c in LETTER_REV:
            numeric = False
            ch = LETTER_REV[c]
            if cap_next or cap_word:
                ch = ch.upper()
            cap_next = False
            out.append(ch)
            i += 1
            continue
        if (c,) in SYM_REV:
            out.append(SYM_REV[(c,)])
            numeric = False
            cap_word = False
            i += 1
            continue
        out.append("?")
        i += 1
    return "".join(out)


def to_unicode(cells: list[int]) -> str:
    return "".join(chr(0x2800 + c) for c in cells)


def dots_of(cell: int) -> list[int]:
    return [d + 1 for d in range(6) if cell & (1 << d)]


if __name__ == "__main__":
    for t in ['say "hi"', "x² + 3 ÷ 2", "café", "a < b", "Mitochondrion", "y = x^2 - 4", "-4", "12", "3.5", "2a", "DNA", "apple, pear"]:
        cs = encode(t)
        print(f"{t!r:20} {to_unicode(cs)}  -> {decode(cs)!r}")
