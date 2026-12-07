found = 0
while found < 3:
    swim(1)
    if item_here():
        grab()
        found = found + 1
