pipeline {
    agent any
    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timeout(time: 45, unit: 'MINUTES')
    }
    stages {
        stage('Checkout') {
            steps {
                deleteDir()
                script {
                    def revision = checkout scm
                    echo "Repository: Raheel-ahm/Specpilot | Branch: ${revision.GIT_BRANCH} | Commit: ${revision.GIT_COMMIT}"
                }
                sh '''
                    set -eu
                    test -f frontend/package.json
                    test -f backend/package.json
                    test -f ai-service/requirements.txt
                    echo "Checkout successful"
                '''
            }
        }
        stage('Docker') {
            steps {
                sh 'docker version'
            }
        }
        stage('Kubernetes access') {
            steps {
                sh '''
                    set -eu
                    kubectl auth can-i create deployments -n specpilot
                    kubectl get secret dockerhub-secret -n specpilot -o name
                '''
            }
        }
        stage('Build frontend') {
            agent {
                docker {
                    image 'node:22-bookworm'
                    reuseNode true
                }
            }
            steps {
                dir('frontend') {
                    sh '''
                        set -eu
                        export HOME=/tmp
                        npm ci --no-audit --no-fund
                        npm run build
                        test -s dist/index.html
                    '''
                }
            }
        }
        stage('Build backend') {
            agent {
                docker {
                    image 'node:22-bookworm'
                    reuseNode true
                }
            }
            steps {
                dir('backend') {
                    sh '''
                        set -eu
                        export HOME=/tmp
                        npm ci --no-audit --no-fund
                        node --check src/server.js
                        find src -name '*.js' -type f -print0 | xargs -0 -n1 node --check
                    '''
                }
            }
        }
        stage('Build AI service') {
            agent {
                docker {
                    image 'python:3.11-bookworm'
                    reuseNode true
                }
            }
            steps {
                dir('ai-service') {
                    sh '''
                        set -eu
                        export HOME=/tmp PIP_NO_CACHE_DIR=1
                        python -m venv .venv
                        . .venv/bin/activate
                        python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
                        python -m pip install -r requirements.txt
                        python -m pip check
                        python -m compileall -q app
                    '''
                }
            }
        }
    }
}
