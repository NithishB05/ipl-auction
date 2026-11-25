@echo off
echo ============================================
echo   IPL Auction - GitHub Push Setup Script
echo ============================================
echo.

cd /d "C:\Users\nithi\OneDrive\Desktop\IPLauction"

echo [1/5] Initializing Git repository...
git init

echo.
echo [2/5] Adding all files...
git add .

echo.
echo [3/5] Creating first commit...
git commit -m "Initial commit: IPL Auction React app"

echo.
echo [4/5] Setting branch to main...
git branch -M main

echo.
echo [5/5] Connecting to GitHub and pushing...
git remote remove origin 2>nul
git remote add origin https://github.com/NithishB05/ipl-auction.git
git push -u origin main

echo.
echo ============================================
echo   DONE! Check above for any errors.
echo   A browser may have opened to sign in.
echo ============================================
pause
