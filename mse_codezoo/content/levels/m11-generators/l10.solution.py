def route():
    for n in range(1, 4):
        yield n

for hop in route():
    fly(hop)
    grab()
