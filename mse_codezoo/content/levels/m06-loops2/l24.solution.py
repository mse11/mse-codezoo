for i in range(2):
    while peek() > 0:
        step(peek())
        grab()
    turn_right()
