from pathlib import Path
import subprocess
import sys


stock = Path(__file__).with_name("stock.py")
rows = subprocess.check_output([sys.executable, str(stock), "list"], text=True)
for row in rows.splitlines():
    sku, quantity = row.split("\t")
    if int(quantity) == 0:
        print(sku)
