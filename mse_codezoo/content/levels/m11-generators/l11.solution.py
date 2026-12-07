def route():
    n = 1
    while n <= 4:
        yield n
        n = n * 2

for hop in route():
    fly(hop)
    grab()
