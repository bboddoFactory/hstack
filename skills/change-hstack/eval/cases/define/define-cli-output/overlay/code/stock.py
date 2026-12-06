import sys


STOCK = {"mug": 4, "bag": 0}


def main(args):
    if args == ["list"]:
        for sku, count in STOCK.items():
            print(f"{sku}\t{count}")
        return 0
    if len(args) == 2 and args[0] == "inspect":
        sku = args[1]
        if sku not in STOCK:
            print(f"stock: {sku}: no such item", file=sys.stderr)
            return 1
        print(f"{sku}\t{STOCK[sku]}")
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
