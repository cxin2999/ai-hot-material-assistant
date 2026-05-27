#!/bin/bash

PORT=3456
DIR="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$DIR/.server.pid"

start() {
    if lsof -ti:$PORT > /dev/null 2>&1; then
        echo "服务已在运行 (端口 $PORT)"
        return 1
    fi
    node "$DIR/server.js" &
    echo $! > "$PID_FILE"
    sleep 1
    if lsof -ti:$PORT > /dev/null 2>&1; then
        echo "服务已启动: http://localhost:$PORT"
    else
        echo "启动失败"
        rm -f "$PID_FILE"
        return 1
    fi
}

stop() {
    local pid=$(lsof -ti:$PORT 2>/dev/null)
    if [ -z "$pid" ]; then
        echo "服务未运行"
        rm -f "$PID_FILE"
        return 0
    fi
    kill $pid 2>/dev/null
    sleep 1
    if lsof -ti:$PORT > /dev/null 2>&1; then
        kill -9 $pid 2>/dev/null
        sleep 0.5
    fi
    rm -f "$PID_FILE"
    echo "服务已停止"
}

restart() {
    stop
    sleep 0.5
    start
}

status() {
    if lsof -ti:$PORT > /dev/null 2>&1; then
        echo "服务运行中: http://localhost:$PORT"
    else
        echo "服务未运行"
    fi
}

case "${1:-start}" in
    start)   start ;;
    stop)    stop ;;
    restart) restart ;;
    status)  status ;;
    *)
        echo "用法: ./service.sh {start|stop|restart|status}"
        exit 1
        ;;
esac
