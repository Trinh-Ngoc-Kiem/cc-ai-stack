//go:build !windows

package app

import "syscall"

var sigterm = syscall.SIGTERM
